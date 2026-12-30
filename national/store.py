"""SQLite and Wrangler backends; SQL values are encoded, never interpolated raw."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import re
import sqlite3
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
SCHEMA = Path(__file__).with_name("schema.sql")
POLICE_TERMS = Path(__file__).with_name("police-terms.json")
# Reserve the audit row and its primary-key index, separately from ingestion totals.
RUN_WRITE_RESERVE = 2
# Seconds to wait before the second and third attempt of a failed remote read.
READ_RETRY_DELAYS = (2, 5)


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def sql_value(value):
    if value is None:
        return "NULL"
    if type(value) is int:
        return str(value)
    if not isinstance(value, str):
        raise ValueError("SQL values must be strings, integers or null")
    # Hex literals round-trip NUL, quotes, backslashes and newlines in both engines.
    return "CAST(X'" + value.encode("utf-8").hex() + "' AS TEXT)"


def police_terms():
    data = json.loads(POLICE_TERMS.read_text(encoding="utf-8"))
    terms = data.get("terms") if data.get("version") == 1 else None
    if not isinstance(terms, list) or any(not isinstance(term, str) or not term for term in terms) or len(set(terms)) != len(terms):
        raise ValueError("invalid police terms")
    return terms


class Store:
    def apply_schema(self):
        columns = {row["name"] for row in self.query("PRAGMA table_info(records)")}
        written = 0
        if columns:
            for column in ("proposer", "cosigners", "committee", "outcome"):
                if column not in columns:
                    try:
                        written += self.execute_batch(f"ALTER TABLE records ADD COLUMN {column} TEXT;")
                    except Exception:
                        # Another sync may have added the column after our PRAGMA.
                        if column not in {row["name"] for row in self.query("PRAGMA table_info(records)")}:
                            raise
        written += self.execute_batch(SCHEMA.read_text(encoding="utf-8"))
        terms = police_terms()
        stored = {row["term"] for row in self.query("SELECT term FROM police_terms")}
        if stored == set(terms):
            return written
        statements = ["DELETE FROM police_terms;", "DELETE FROM police_records;"]
        if terms:
            statements.append("INSERT INTO police_terms(term) VALUES "
                              + ",".join("(" + sql_value(term) + ")" for term in terms) + ";")
            conditions = " OR ".join("instr(title, " + sql_value(term) + ") > 0" for term in terms)
            statements.append("INSERT OR IGNORE INTO police_records(record_id) SELECT id FROM records WHERE "
                              + conditions + ";")
        return written + self.execute_batch("\n".join(statements))

    def external_ids(self, source_id):
        rows = self.query("SELECT external_id FROM records WHERE source_id="
                          + sql_value(source_id) + " ORDER BY external_id")
        return [row["external_id"] for row in rows]

    def stored_outcomes(self, source_id):
        rows = self.query("SELECT external_id, outcome FROM records WHERE source_id="
                          + sql_value(source_id) + " ORDER BY external_id")
        return [(row["external_id"], row["outcome"]) for row in rows]

    def stored_titles(self, source_id):
        rows = self.query("SELECT external_id, title FROM records WHERE source_id="
                          + sql_value(source_id) + " ORDER BY external_id")
        return {row["external_id"]: row["title"] for row in rows}

    def stored_rows(self, source_id):
        rows = self.query("SELECT external_id, title, case_number, event_date,"
                          " proposer, outcome FROM records WHERE source_id="
                          + sql_value(source_id) + " ORDER BY external_id")
        return {row["external_id"]: {"title": row["title"],
                                    "case_number": row["case_number"],
                                    "event_date": row["event_date"],
                                    "proposer": row["proposer"],
                                    "outcome": row["outcome"]}
                for row in rows}

    def existing_hashes(self, source_id, external_ids):
        found = {}
        values = [sql_value(v) for v in external_ids]
        start = 0
        while start < len(values):
            # Each remote query costs ~1.3 s regardless of size. npm's wrangler.cmd goes through
            # cmd.exe, whose 8,191-char line limit (8,200 failed locally) also holds the other args.
            end, size = start + 1, len(values[start])
            while end < len(values) and size + len(values[end]) + 1 <= 5000:
                size += len(values[end]) + 1
                end += 1
            rows = self.query("SELECT external_id, content_sha256 FROM records WHERE source_id="
                              + sql_value(source_id) + " AND external_id IN ("
                              + ",".join(values[start:end]) + ")")
            found.update((row["external_id"], row["content_sha256"]) for row in rows)
            start = end
        return found

    def source_hash(self, source_id):
        rows = self.query("SELECT registry_sha256 FROM sources WHERE source_id=" + sql_value(source_id))
        return rows[0]["registry_sha256"] if rows else None

    def rows_written_today(self):
        # The loader stops before starting a batch on a different UTC day.
        rows = self.query("SELECT COALESCE(SUM(rows_written),0) + COUNT(*) * "
                          + str(RUN_WRITE_RESERVE) + " AS total FROM runs WHERE substr(started_at,1,10)="
                          + sql_value(utc_now()[:10]))
        return int(rows[0]["total"])

    def resume_cursor(self, source_id):
        rows = self.query("SELECT status,cursor_after FROM runs WHERE source_id=" + sql_value(source_id)
                          + " ORDER BY rowid DESC LIMIT 1")
        if rows and rows[0]["status"] in {"BUDGET_STOPPED", "CAPACITY_BLOCKED", "ERROR"}:
            return json.loads(rows[0]["cursor_after"]) if rows[0]["cursor_after"] is not None else None
        return None

    def latest_run(self, source_id):
        rows = self.query("SELECT status,finished_at,cursor_after FROM runs WHERE source_id=" + sql_value(source_id)
                          + " ORDER BY rowid DESC LIMIT 1")
        return rows[0] if rows else None

    def zero_row_streak(self, source_id):
        """Latest completed runs (at most two) that all fetched 0 rows, for a source that once had data."""
        rows = self.query("SELECT fetched, EXISTS(SELECT 1 FROM runs WHERE fetched > 0 AND source_id="
                          + sql_value(source_id) + ") AS had_data FROM runs WHERE source_id="
                          + sql_value(source_id) + " AND (status='OK' OR substr(error,1,13)='ZeroRowsError')"
                          + " ORDER BY rowid DESC LIMIT 2")
        if not rows or not rows[0]["had_data"] or any(row["fetched"] for row in rows):
            return 0
        return len(rows)

    def record_run(self, run):
        keys = ("run_id", "source_id", "started_at", "finished_at", "status", "fetched", "changed",
                "rows_written", "cursor_before", "cursor_after", "error")
        values = dict(run)
        for key in ("cursor_before", "cursor_after"):
            values[key] = json.dumps(values[key], ensure_ascii=False) if values[key] is not None else None
        return self.execute_batch("INSERT INTO runs (" + ",".join(keys) + ") VALUES ("
                                  + ",".join(sql_value(values[key]) for key in keys) + ");")


class SqliteStore(Store):
    def __init__(self, path):
        self.connection = sqlite3.connect(path)
        self.connection.row_factory = sqlite3.Row
        self.connection.execute("PRAGMA foreign_keys=ON")

    def query(self, sql):
        return [dict(row) for row in self.connection.execute(sql)]

    def execute_batch(self, sql):
        before = self.connection.total_changes
        try:
            self.connection.executescript("BEGIN;\n" + sql + "\nCOMMIT;")
        except Exception:
            self.connection.rollback()
            raise
        return self.connection.total_changes - before

    def database_size_bytes(self):
        return (self.query("PRAGMA page_count")[0]["page_count"]
                * self.query("PRAGMA page_size")[0]["page_size"])

    def close(self):
        self.connection.close()


class WranglerD1Store(Store):
    def __init__(self, *, remote=False, database="govintel-national"):
        self.remote = remote
        self.database = database
        self.cwd = ROOT / "workers/query-gateway"
        self.command = shutil.which("wrangler")
        if not self.command:
            raise RuntimeError("Wrangler must already be installed")

    def _call(self, args):
        result = subprocess.run([self.command, "d1", *args, "--json"], cwd=self.cwd,
                                capture_output=True, text=True, encoding="utf-8", check=False)
        if result.returncode:
            # Wrangler says why on stdout (the --json error object) or stderr. The tail goes
            # into public logs and report artifacts, so the API token is never passed through.
            detail = " ".join(f"{result.stdout or ''} {result.stderr or ''}".split())
            token = os.environ.get("CLOUDFLARE_API_TOKEN")
            if token:
                detail = detail.replace(token, "***")
            raise RuntimeError(f"Wrangler command failed (exit {result.returncode}): {detail[-600:]}")
        # Remote --file prints upload progress lines ("├ ...") before the JSON on stdout.
        start = re.search(r"^[\[{]", result.stdout, re.M)
        if start is None:
            raise RuntimeError("Wrangler returned no JSON output")
        data = json.loads(result.stdout[start.start():])
        entries = data if isinstance(data, list) else [data]
        if any(entry.get("success") is False for entry in entries):
            raise RuntimeError("Wrangler reported an unsuccessful operation")
        return entries

    def _execute(self, *args):
        return self._call(["execute", self.database, "--remote" if self.remote else "--local", *args])

    def _read_call(self, call):
        # Remote Wrangler calls flake; retry twice, then raise the last error unchanged.
        # Local calls and writes (execute_batch) never retry: a write may already be applied.
        if not self.remote:
            return call()
        for attempt in range(len(READ_RETRY_DELAYS) + 1):
            try:
                return call()
            except (RuntimeError, ValueError):
                if attempt == len(READ_RETRY_DELAYS):
                    raise
                time.sleep(READ_RETRY_DELAYS[attempt])

    def query(self, sql):
        entries = self._read_call(lambda: self._execute("--command", sql))
        return [row for entry in entries for row in entry.get("results", [])]

    def execute_batch(self, sql):
        # Closed before spawning: Windows does not allow Wrangler to reopen a locked file.
        if not self.remote:
            # Wrangler local strips meta.rows_written; measure SQLite changes in
            # the SAME batch/connection, including FTS triggers, rather than guess.
            sql = "SELECT total_changes() AS national_changes;\n" + sql + "\nSELECT total_changes() AS national_changes;"
        with tempfile.TemporaryDirectory(prefix="national-", dir=self.cwd) as directory:
            path = Path(directory) / "batch.sql"
            path.write_text(sql, encoding="utf-8")
            entries = self._execute("--file", str(path))
        if not self.remote and not all("rows_written" in entry.get("meta", {}) for entry in entries):
            return int(entries[-1]["results"][0]["national_changes"]) - int(entries[0]["results"][0]["national_changes"])
        # Missing remote accounting must fail closed, not silently become zero.
        return sum(int(entry["meta"]["rows_written"]) for entry in entries)

    def database_size_bytes(self):
        if self.remote:
            info = self._read_call(lambda: self._call(["info", self.database]))[0]
            # Recent Wrangler renames the API's file_size to database_size.
            return int(info["file_size"] if "file_size" in info else info["database_size"])
        # d1 info is remote-only and D1 denies PRAGMA page_count (SQLITE_AUTH); size the miniflare files.
        # shortcut: sums every local D1 file in this worker's state, fine while it binds one database.
        return sum(path.stat().st_size for path in (self.cwd / ".wrangler/state/v3/d1").rglob("*.sqlite"))  # WAL/SHM are uncheckpointed scratch, not database size

    def close(self):
        pass
