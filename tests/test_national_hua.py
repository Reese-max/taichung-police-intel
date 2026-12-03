"""Offline replay of the reduced Hualien latest-proposals page captured on 2026-12-03."""
import copy
import importlib.util
import json
import re
import unittest
from unittest.mock import patch

from national.adapters.hua import HuaAdapter
from national.loader import load
from national.store import ROOT, SqliteStore
from tests.test_national_w2b import Replay, fixture


SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
PAGE = "https://www.hlcc.gov.tw/proposal_data.php"


def replay(body=None):
    return [("GET", "proposal_data.php", fixture("hua-proposal_data.html") if body is None else body)]


class HuaTests(unittest.TestCase):
    def setUp(self):
        for target, kwargs in [("requests.sessions.Session.request", {"side_effect": AssertionError("network forbidden")}),
                               ("intel_v2.http_fetch.time.sleep", {})]:
            patcher = patch(target, **kwargs)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.store = SqliteStore(":memory:")
        self.store.apply_schema()
        self.addCleanup(self.store.close)

    def adapter(self, body=None):
        source = copy.deepcopy(SOURCES["N-COUNCIL-HUA"])
        session = Replay(replay(body))
        return source, HuaAdapter(source, session=session), session

    def run_load(self, body=None):
        source, adapter, session = self.adapter(body)
        run = load(self.store, source, adapter, runner=source["runner"])
        return run, session

    def test_mapping_kinds_title_cut_links_and_single_get(self):
        run, session = self.run_load()
        self.assertEqual((run["status"], run["fetched"], run["changed"]), ("OK", 6, 6), run)
        self.assertFalse(session.steps)
        self.assertEqual([(method, url) for method, url, _ in session.calls], [("GET", PAGE)])
        rows = self.store.query("SELECT * FROM records WHERE source_id='N-COUNCIL-HUA' ORDER BY id")
        self.assertEqual([r["kind"] for r in rows],
                         ["bill_gov", "bill_gov", "bill", "bill", "bill_other", "bill_other"])
        self.assertTrue(all(re.fullmatch(r"hua:[0-9a-f]{64}", r["external_id"]) for r in rows))
        self.assertEqual(rows[0]["title"], "檢送116年度本縣總預算案暨附屬單位預算，請審議。")
        self.assertNotIn("小組審查意見", rows[0]["title"])
        self.assertEqual(rows[0]["case_number"], "第 20 屆 第 8 次 定期大會 財政 (主計處) 案號1")
        self.assertEqual(rows[0]["event_date"], "2026-11-06")
        self.assertEqual(rows[0]["authority"], "花蓮縣政府")
        self.assertEqual(rows[0]["official_url"], "https://www.hlcc.gov.tw/upfile/20261119084405-144.pdf")
        self.assertEqual(rows[1]["official_url"], PAGE)
        self.assertEqual(rows[2]["authority"], "林玉芬")
        self.assertEqual(rows[3]["official_url"], "https://www.hlcc.gov.tw/upfile/20261119091348-127.doc")
        self.assertEqual(rows[4]["authority"], "花蓮縣議會")
        self.assertTrue(all(r["license"] == SOURCES["N-COUNCIL-HUA"]["license"] for r in rows))

    def test_external_ids_are_stable_when_a_card_is_removed(self):
        def records(body):
            source, adapter, _ = self.adapter(body)
            result, cursor = [], None
            while True:
                page, cursor = adapter.fetch(source, cursor)
                result.extend(page)
                if cursor is None:
                    return result

        full = records(None)
        body = fixture("hua-proposal_data.html").decode("utf-8")
        body = re.sub(r"<table\b.*?</table>", "", body, count=1, flags=re.S).encode("utf-8")
        reduced = records(body)
        self.assertEqual(len(reduced), len(full) - 1)
        full_ids = {r["case_number"]: r["external_id"] for r in full}
        for record in reduced:
            self.assertEqual(record["external_id"], full_ids[record["case_number"]])

    def test_second_sync_is_idempotent(self):
        first, _ = self.run_load()
        self.assertEqual((first["status"], first["changed"]), ("OK", 6), first)
        second, _ = self.run_load()
        self.assertEqual((second["status"], second["changed"], second["rows_written"]), ("OK", 0, 0), second)
        self.assertEqual(self.store.query("SELECT count(*) AS n FROM records WHERE source_id='N-COUNCIL-HUA'")[0]["n"], 6)

    def test_nonempty_panes_are_cursor_pages_and_non_iso_date_is_null(self):
        source, adapter, _ = self.adapter()
        cursors, cursor = [], None
        while True:
            _, cursor = adapter.fetch(source, cursor)
            cursors.append(cursor)
            if cursor is None:
                break
        self.assertEqual(cursors, ["tabs-3-tab-2", "tabs-3-tab-4", None])

        body = fixture("hua-proposal_data.html").replace(b"2026-11-06", "未定".encode("utf-8"), 1)
        run, _ = self.run_load(body)
        self.assertEqual(run["status"], "OK", run)
        row = self.store.query("SELECT event_date FROM records WHERE source_id='N-COUNCIL-HUA' ORDER BY id")[0]
        self.assertIsNone(row["event_date"])

    def test_missing_required_label_and_empty_page_error_before_writes(self):
        missing = fixture("hua-proposal_data.html").replace("決議日期".encode("utf-8"), "缺失標籤".encode("utf-8"), 1)
        empty = b"<html><body><div id=\"tabs-3-tab-1\"></div></body></html>"
        for body, marker in ((missing, "missing HUA required label"), (empty, "missing HUA proposals")):
            with self.subTest(marker=marker):
                run, _ = self.run_load(body)
                self.assertEqual(run["status"], "ERROR")
                self.assertIn(marker, run["error"])
                self.assertEqual(run["changed"], 0)
                self.assertEqual(self.store.query("SELECT count(*) AS n FROM records")[0]["n"], 0)
                self.assertEqual(self.store.query("SELECT count(*) AS n FROM sources")[0]["n"], 0)

    def test_cli_wires_hua_adapter(self):
        spec = importlib.util.spec_from_file_location("hua_sync", ROOT / "scripts/national-sync.py")
        cli = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cli)
        self.assertIs(cli.ADAPTERS["hua"], HuaAdapter)
        self.assertEqual(cli.SOURCE_ADAPTERS["N-COUNCIL-HUA"], "hua")


if __name__ == "__main__":
    unittest.main()
