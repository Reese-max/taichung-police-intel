import contextlib
import importlib.util
import io
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

from national.adapters.ntp_qa import NtpQaAdapter, qa_source as ntp_qa_source
from national.adapters.tdx import TdxAdapter
from national.adapters.txg_qa import TxgQaAdapter, qa_source as txg_qa_source
from national.loader import load
from national.store import ROOT, SqliteStore

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
SOURCE = SOURCES["N-COUNCIL-TXG"]
ROW = {"kind": "bill", "external_id": "txg:1", "title": "警察局預算案", "case_number": "1",
       "event_date": None, "official_url": SOURCE["official_url_hosts"][0]}


class Adapter:
    def __init__(self, records=(), **attributes):
        self.records, self.warnings = list(records), []
        self.__dict__.update(attributes)

    def fetch(self, source, cursor):
        return self.records, None


class ZeroRowGuardTests(unittest.TestCase):
    def setUp(self):
        self.store = SqliteStore(":memory:")
        self.store.apply_schema()
        self.addCleanup(self.store.close)

    def run_once(self, *args, **attributes):
        return load(self.store, SOURCE, Adapter(*args, **attributes), runner="github-actions")

    def test_nothing_parsed_is_an_error_even_on_the_first_run(self):
        for attributes in ({}, {"base_records": 0}):
            run = self.run_once(**attributes)
            self.assertEqual((run["status"], run["exit_code"]), ("ERROR", 1))
            self.assertIn("ZeroRowsError", run["error"])
        self.assertEqual(self.store.latest_run(SOURCE["national_source_id"])["status"], "ERROR")

    def test_unchanged_records_are_still_a_success(self):
        self.assertEqual(self.run_once([ROW])["changed"], 1)
        run = self.run_once([ROW])
        self.assertEqual((run["status"], run["fetched"], run["changed"]), ("OK", 1, 0))

    def test_third_consecutive_filtered_empty_run_fails_after_earlier_data(self):
        self.run_once([ROW])
        statuses = [self.run_once(base_records=5)["status"] for _ in range(4)]
        self.assertEqual(statuses, ["OK", "OK", "ERROR", "ERROR"])  # stays red until rows return
        self.assertEqual(self.run_once([ROW])["status"], "OK")
        self.assertEqual(self.run_once(base_records=5)["status"], "OK")

    def test_network_errors_do_not_count_as_empty_runs(self):
        self.run_once([ROW])
        self.run_once(base_records=5)
        broken = Mock(fetch=Mock(side_effect=ConnectionError("down")), warnings=[])
        for _ in range(3):
            load(self.store, SOURCE, broken, runner="github-actions")
        self.assertEqual(self.run_once(base_records=5)["status"], "OK")

    def test_source_that_never_had_rows_is_not_failed_by_the_streak(self):
        self.assertEqual([self.run_once(base_records=5)["status"] for _ in range(4)], ["OK"] * 4)

    def test_declared_empty_answer_passes_until_the_third_run_in_a_row(self):
        self.assertIs(TdxAdapter.empty_ok, True)
        self.assertEqual([self.run_once(empty_ok=True)["status"] for _ in range(4)], ["OK"] * 4)  # never had data
        self.run_once([ROW])
        self.assertEqual([self.run_once(empty_ok=True)["status"] for _ in range(4)], ["OK", "OK", "ERROR", "ERROR"])

    def test_empty_run_failure_still_purges_expired_records(self):
        source = {**SOURCE, "scope": {**SOURCE["scope"], "retention_days": 30}}
        load(self.store, SOURCE, Adapter([{**ROW, "event_date": "2020-01-01"}]), runner="github-actions")
        run = load(self.store, source, Adapter(), runner="github-actions")
        self.assertEqual((run["status"], run["deleted"]), ("ERROR", 1))

    def test_dry_run_reports_nothing_parsed(self):
        run = load(None, SOURCE, Adapter(), runner="github-actions", dry_run=True, emit=lambda sql: None)
        self.assertEqual(run["status"], "ERROR")
        run = load(None, SOURCE, Adapter(base_records=5), runner="github-actions", dry_run=True,
                   emit=lambda sql: None)
        self.assertEqual(run["status"], "OK")


class AdapterBaseCountTests(unittest.TestCase):
    def txg_run(self, rows):
        """One daily run against a listing that honours the requested dates."""
        source = txg_qa_source(SOURCE)
        adapter = TxgQaAdapter(source, session=Mock(headers={}), today=date(2027, 2, 15))

        def request(url, **kwargs):
            query = parse_qs(urlsplit(url).query)
            return {"success": True, "data": {"totalPages": 1, "data": [
                row for row in rows if query["dateStart"][0] <= row["date"] <= query["dateEnd"][0]]}}

        adapter.request = request
        exchange = {**ROW, "kind": "council_qa", "official_url": source["official_url_hosts"][0]}
        with patch.object(adapter, "_meeting_records",
                          side_effect=lambda pid, day: [{**exchange, "external_id": pid}] if pid.endswith("1") else []):
            return load(self.store, source, adapter, runner=source["runner"])

    @staticmethod
    def meeting(number, day, kind="業務質詢"):
        return {"proceedingsId": f"00000000-0000-0000-0000-{number:012d}", "date": day, "meetingTypeName": kind}

    def test_txg_recess_reads_the_latest_meetings_and_stays_ok(self):
        self.store = SqliteStore(":memory:")
        self.store.apply_schema()
        self.addCleanup(self.store.close)
        rows = [self.meeting(1, "2026-09-03"), self.meeting(2, "2027-02-01", "大會")]
        for _ in range(4):
            run = self.txg_run(rows)
            self.assertEqual((run["status"], run["fetched"]), ("OK", 1))
            self.assertIn("re-read the newest 1 meetings", run["warnings"][0])

    def test_txg_source_that_lost_its_meetings_fails_at_once(self):
        renamed = [self.meeting(1, "2026-09-03", "業務質詢（改名）"), self.meeting(11, "2027-02-01", "業務質詢（改名）")]
        unpaired = [self.meeting(2, "2026-09-03"), self.meeting(12, "2027-02-01")]
        for rows in ([], renamed, unpaired):
            self.store = SqliteStore(":memory:")
            self.store.apply_schema()
            self.addCleanup(self.store.close)
            run = self.txg_run(rows)
            self.assertEqual((run["status"], run["fetched"]), ("ERROR", 0))
            self.assertIn("ZeroRowsError", run["error"])

    def test_new_taipei_scanned_pdfs_fail_when_run_by_hand(self):
        source = ntp_qa_source(SOURCES["N-COUNCIL-NWT"])
        adapter = NtpQaAdapter(source, session=Mock(headers={}))
        book = ('<a href="/Home/BookAgenda?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02">第4屆第8次定期會</a>')
        annex = '<a href="/Mam/BookAnnex/202609/x.pdf">9月2日林議員國春個人書面質詢及答復</a>'

        def respond(url, *, max_bytes, output_file=None):
            return Mock(content=(annex if "BookAnnex" in url else book).encode("utf-8"))

        with patch.object(adapter, "response", side_effect=respond), \
                patch("national.adapters.ntp_qa.pdf_pages", return_value=["", ""]):
            run = load(None, source, adapter, runner=source["runner"], dry_run=True, emit=lambda sql: None)
        self.assertEqual(run["status"], "ERROR")
        self.assertIn("ZeroRowsError", run["error"])


class PausedSourceTests(unittest.TestCase):
    def test_default_sync_lists_the_paused_source_and_explicit_source_runs_it(self):
        spec = importlib.util.spec_from_file_location("national_sync_paused", ROOT / "scripts/national-sync.py")
        cli = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cli)
        sid = "N-COUNCIL-NWT-QA"
        for argv, attempted in ((["--dry-run"], False), (["--dry-run", "--source", sid], True)):
            constructor, errors = Mock(), io.StringIO()
            with patch.object(cli, "ADAPTERS", {"ntp_qa": constructor}), \
                    patch.object(cli, "SOURCE_ADAPTERS", {sid: "ntp_qa"}), \
                    patch.object(cli, "load", return_value={"status": "OK", "exit_code": 0, "warnings": []}), \
                    patch.dict(cli.os.environ, {"NATIONAL_RUNNER": "xisx-pc"}), \
                    patch.object(cli.sys, "argv", ["national-sync", *argv]), \
                    contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(errors):
                self.assertEqual(cli.main(), 0)
            self.assertEqual(constructor.called, attempted)
            if not attempted:
                run = json.loads(errors.getvalue())["runs"][0]
                self.assertEqual((run["status"], run["reason"]), ("SKIPPED", "PAUSED"))
                self.assertIn("OCR", run["warnings"][0])


if __name__ == "__main__":
    unittest.main()
