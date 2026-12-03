"""Offline replay of reduced Hsinchu proposal list pages captured on 2026-12-03."""
import copy
import importlib.util
import json
import re
import unittest
from unittest.mock import patch

from national.adapters.hsz import HszAdapter
from national.loader import load
from national.store import ROOT, SqliteStore
from tests.test_national_w2b import Replay, fixture

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
BASE = "https://www.hsinchu-cc.gov.tw/tc/proposal.aspx"
R5P1 = BASE + "?pn=1&mid=42&cc=&c=&m=&pp=&pc=&r=5&kk=&key=&cchk="
R5P2 = BASE + "?pn=2&mid=42&cc=&c=&m=&pp=&pc=&r=5&kk=&key=&cchk="
R6P1 = BASE + "?pn=1&mid=42&cc=&c=&m=&pp=&pc=&r=6&kk=&key=&cchk="
R7P1 = BASE + "?pn=1&mid=42&cc=&c=&m=&pp=&pc=&r=7&kk=&key=&cchk="


def steps(overrides=None):
    bodies = {
        "r5p1": fixture("hsz-r5-p1.html"),
        "r5p2": fixture("hsz-r5-p2.html"),
        "r6p1": fixture("hsz-r6-p1.html"),
        "r7p1": fixture("hsz-r7-p1.html"),
    }
    bodies.update(overrides or {})
    return [("GET", "pn=1&mid=42&cc=&c=&m=&pp=&pc=&r=5&", bodies["r5p1"]),
            ("GET", "pn=2&mid=42&cc=&c=&m=&pp=&pc=&r=5&", bodies["r5p2"]),
            ("GET", "pn=1&mid=42&cc=&c=&m=&pp=&pc=&r=6&", bodies["r6p1"]),
            ("GET", "pn=1&mid=42&cc=&c=&m=&pp=&pc=&r=7&", bodies["r7p1"])]


def without_rows(body, row_id):
    return re.sub(r'\n?<ul id="' + row_id + r'" class="proposal-information-content__box01 flex">.*?</ul>',
                  "", body.decode("utf-8"), flags=re.S).encode("utf-8")


def without_first_meeting_cell(body):
    text = body.decode("utf-8")
    start = text.find('<ul id="htmlAA"')
    end = text.find("</ul>", start)
    row = re.sub(r'\s*<li class="proposal-detail proposal-li02.*?</li>', "", text[start:end], count=1, flags=re.S)
    return (text[:start] + row + text[end:]).encode("utf-8")


def short_page_with_next():
    text = fixture("hsz-r5-p2.html").decode("utf-8")
    link = ('<li><a href="?pn=3&mid=42&cc=&c=&m=&pp=&pc=&r=5&kk=&key=&cchk=" '
            'title="下一頁"><strong>下一頁</strong></a></li>\n</ul>\n</div>')
    return text.replace("</ul>\n</div>", link, 1).encode("utf-8")


class HszTests(unittest.TestCase):
    def setUp(self):
        for target, kwargs in [("requests.sessions.Session.request", {"side_effect": AssertionError("network forbidden")}),
                               ("intel_v2.http_fetch.time.sleep", {})]:
            patcher = patch(target, **kwargs)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.store = SqliteStore(":memory:")
        self.store.apply_schema()
        self.addCleanup(self.store.close)

    def adapter(self, overrides=None):
        source = copy.deepcopy(SOURCES["N-COUNCIL-HSZ"])
        session = Replay(steps(overrides))
        return source, HszAdapter(source, session=session), session

    def run_load(self, overrides=None):
        source, adapter, session = self.adapter(overrides)
        run = load(self.store, source, adapter, runner=source["runner"])
        return run, session

    def test_mapping_get_order_pagination_stop_and_no_detail_pdf_or_r8(self):
        run, session = self.run_load()
        self.assertEqual((run["status"], run["fetched"], run["changed"]), ("OK", 16, 16), run)
        self.assertFalse(session.steps)
        self.assertEqual([(method, url) for method, url, _ in session.calls],
                         [("GET", R5P1), ("GET", R5P2), ("GET", R6P1), ("GET", R7P1)])
        self.assertFalse(any(method != "GET" or "r=8" in url or "/upload/" in url or "Detail" in url
                             for method, url, _ in session.calls))
        rows = self.store.query("SELECT * FROM records WHERE source_id='N-COUNCIL-HSZ' ORDER BY id")
        self.assertEqual(len(rows), 16)
        self.assertEqual([r["kind"] for r in rows[:12]], ["bill"] * 12)
        self.assertEqual([r["kind"] for r in rows[12:]], ["bill_gov", "bill_gov", "bill_other", "bill_other"])
        self.assertEqual(rows[0]["external_id"], "hsz:5:11:民政類乙111955號")
        self.assertEqual(rows[0]["title"],
                         "建請市府評估於慈祥路靠近公道五路二段周邊適當位置增設監視器，並加強夜間巡查及環境維護，以提升居民夜間通行安全。")
        self.assertEqual(rows[0]["case_number"], "第11屆第8次定期會 民政類乙111955號")
        self.assertEqual(rows[0]["event_date"], "2026-10-06")
        self.assertEqual(rows[0]["authority"], "李國璋")
        self.assertEqual(rows[0]["official_url"], BASE + "?mid=42&cc=11&r=5")
        self.assertEqual(rows[12]["external_id"], "hsz:6:11:財政類甲11563號")
        self.assertEqual(rows[12]["authority"], "新竹市政府")
        self.assertEqual(rows[14]["external_id"], "hsz:7:11:臨動11006號")
        self.assertEqual(rows[14]["authority"], "楊玲宜")
        self.assertTrue(all(len(r["title"]) <= 300 and len(r["authority"]) <= 200 for r in rows))
        self.assertTrue(all(r["license"] == SOURCES["N-COUNCIL-HSZ"]["license"] for r in rows))

    def test_snapshot_page_keys_and_empty_pages_are_skipped(self):
        source, adapter, session = self.adapter()
        cursors, sizes, cursor = [], [], None
        while True:
            records, cursor = adapter.fetch(source, cursor)
            sizes.append(len(records))
            cursors.append(cursor)
            if cursor is None:
                break
        self.assertEqual(sizes, [10, 2, 2, 2])
        self.assertEqual(cursors, ["5-2", "6-1", "7-1", None])

        empty = {"r6p1": without_rows(fixture("hsz-r6-p1.html"), "htmlBB"),
                 "r7p1": without_rows(fixture("hsz-r7-p1.html"), "htmlCC")}
        source, adapter, session = self.adapter(empty)
        cursors, cursor = [], None
        while True:
            _, cursor = adapter.fetch(source, cursor)
            cursors.append(cursor)
            if cursor is None:
                break
        self.assertEqual(cursors, ["5-2", None])

    def test_second_sync_is_idempotent(self):
        first, _ = self.run_load()
        self.assertEqual((first["status"], first["changed"]), ("OK", 16), first)
        second, _ = self.run_load()
        self.assertEqual((second["status"], second["changed"], second["rows_written"]), ("OK", 0, 0), second)
        count = self.store.query("SELECT count(*) AS n FROM records WHERE source_id='N-COUNCIL-HSZ'")[0]["n"]
        self.assertEqual(count, 16)

    def test_duplicate_across_pages_keeps_first_and_warns(self):
        duplicate = fixture("hsz-r5-p2.html").replace("民政類乙111945號".encode("utf-8"),
                                                       "民政類乙111955號".encode("utf-8"), 1)
        run, _ = self.run_load({"r5p2": duplicate})
        self.assertEqual((run["status"], run["fetched"], run["changed"]), ("OK", 15, 15), run)
        self.assertEqual(len(run["warnings"]), 1)
        self.assertIn("duplicate", run["warnings"][0])
        rows = self.store.query("SELECT * FROM records WHERE external_id='hsz:5:11:民政類乙111955號'")
        self.assertEqual(len(rows), 1)
        self.assertTrue(rows[0]["title"].startswith("建請市府評估於慈祥路"))

    def test_bad_or_missing_roc_date_is_null(self):
        body = fixture("hsz-r5-p1.html").replace(b"115-10-06", "未定".encode("utf-8"), 1)
        run, _ = self.run_load({"r5p1": body})
        self.assertEqual(run["status"], "OK", run)
        row = self.store.query("SELECT event_date FROM records WHERE external_id='hsz:5:11:民政類乙111955號'")[0]
        self.assertIsNone(row["event_date"])

    def test_each_guard_errors_before_any_write(self):
        cases = []
        body = fixture("hsz-r5-p1.html").replace("提案人</li>".encode("utf-8"), "提案人異動</li>".encode("utf-8"), 1)
        cases.append(("header", body, "HSZ_HEADER_CHANGED"))
        cases.append(("cells", without_first_meeting_cell(fixture("hsz-r5-p1.html")), "HSZ_ROW_CELL_COUNT"))
        cases.append(("short", short_page_with_next(), "HSZ_SHORT_PAGE"))
        body = fixture("hsz-r5-p1.html").replace("第11屆</li>".encode("utf-8"), "第十一屆</li>".encode("utf-8"), 1)
        cases.append(("term", body, "HSZ_TERM_FORMAT"))
        body = fixture("hsz-r5-p1.html").replace("民政類乙111955號</li>".encode("utf-8"),
                                                  "民政類乙號</li>".encode("utf-8"), 1)
        cases.append(("case", body, "HSZ_CASE_NUMBER_FORMAT"))
        for name, body, marker in cases:
            with self.subTest(name=name):
                run, _ = self.run_load({"r5p1": body})
                self.assertEqual(run["status"], "ERROR")
                self.assertIn(marker, run["error"])
                self.assertEqual(run["changed"], 0)
                self.assertEqual(self.store.query("SELECT count(*) AS n FROM records")[0]["n"], 0)
                self.assertEqual(self.store.query("SELECT count(*) AS n FROM sources")[0]["n"], 0)

    def test_page_cap_errors_before_any_write(self):
        source, adapter, session = self.adapter()
        adapter.MAX_PAGES = 1
        run = load(self.store, source, adapter, runner=source["runner"])
        self.assertEqual(run["status"], "ERROR")
        self.assertIn("HSZ_PAGE_CAP", run["error"])
        self.assertEqual(run["changed"], 0)
        self.assertEqual(len(session.calls), 1)
        self.assertEqual(self.store.query("SELECT count(*) AS n FROM records")[0]["n"], 0)
        self.assertEqual(self.store.query("SELECT count(*) AS n FROM sources")[0]["n"], 0)

    def test_cli_wires_hsz_adapter(self):
        spec = importlib.util.spec_from_file_location("hsz_sync", ROOT / "scripts/national-sync.py")
        cli = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cli)
        self.assertIs(cli.ADAPTERS["hsz"], HszAdapter)
        self.assertEqual(cli.SOURCE_ADAPTERS["N-COUNCIL-HSZ"], "hsz")


if __name__ == "__main__":
    unittest.main()
