"""Offline replay of reduced Yilan Big5 WebForms pages captured on 2026-12-03."""
import copy
import importlib.util
import json
import re
import unittest
from unittest.mock import patch

from national.adapters.html import Document
from national.adapters.ila import IlaAdapter
from national.loader import load
from national.store import ROOT, SqliteStore
from tests.test_national_w2b import Replay, fixture

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
ENTRY = "https://www.ilcc.gov.tw/CSource/C06/C0601Q02.aspx?System_work=4&AP=true&Sysno=H_08&code=a&Enable=1&expireb=20"


def steps(overrides=None):
    bodies = {
        "entry": fixture("ila-entry.html"),
        "p1": fixture("ila-page1.html"),
        "p2": fixture("ila-page2.html"),
    }
    bodies.update(overrides or {})
    return [("GET", "C0601Q02.aspx", bodies["entry"]),
            ("POST", "C0601Q02.aspx", bodies["p1"]),
            ("POST", "C0601Q02.aspx", bodies["p2"])]


def hidden_values(body):
    doc = Document(body.decode("cp950"))
    form = doc.one("form", id="Form1")
    return {node.attrs["name"]: node.attrs.get("value", "")
            for node in form.find("input")
            if node.attrs.get("type", "text").lower() == "hidden" and node.attrs.get("name")}


class IlaReplay(Replay):
    def __init__(self, replay_steps):
        super().__init__(replay_steps)
        self.original = list(replay_steps)

    def request(self, method, url, **kwargs):
        if "C0601M01" in url or "PBrowse" in url:
            raise AssertionError("detail request forbidden")
        if method == "POST":
            data = kwargs.get("data", {})
            post_number = 1 + sum(1 for call in self.calls if call[0] == "POST")
            previous = hidden_values(self.original[post_number - 1][2])
            for key, value in previous.items():
                if data.get(key) != value:
                    raise AssertionError(f"postback field {key} did not use the latest hidden value")
            if data.get("__EVENTARGUMENT") != "" or data.get("__LASTFOCUS") != "":
                raise AssertionError("empty postback focus/argument fields missing")
            if post_number == 1:
                expected = {
                    "__EVENTTARGET": "", "ddlExp_id": "", "ddlmeettypeb": "",
                    "ddlFmotion_category": "", "ddlFmotion_property": "", "txtorderb": "",
                    "txtotimes": "", "txtFmotion_No": "", "Fmotion_people": "", "page": "1",
                }
                for key, value in expected.items():
                    if data.get(key) != value:
                        raise AssertionError(f"search field {key} mismatch")
                if data.get("btSearch") != " -搜尋-".encode("cp950"):
                    raise AssertionError("btSearch was not cp950 bytes")
            elif data.get("__EVENTTARGET") != "btnNext":
                raise AssertionError("pagination did not use btnNext")
        return super().request(method, url, **kwargs)


def row_spans(text):
    start = text.index('id="dg"')
    return [(start + m.start(), start + m.end())
            for m in re.finditer(r"<tr[^>]*>.*?</tr>", text[start:], re.S)]


def mutate_first_data_row(body, mutate):
    text = body.decode("cp950")
    start, end = row_spans(text)[1]
    row = mutate(text[start:end])
    return (text[:start] + row + text[end:]).encode("cp950")


def without_data_row(body, index):
    text = body.decode("cp950")
    start, end = row_spans(text)[index]
    return (text[:start] + text[end:]).encode("cp950")


def replace_in_table(body, old, new):
    text = body.decode("cp950")
    start = text.index('id="dg"')
    pos = text.index(old, start)
    return (text[:pos] + new + text[pos + len(old):]).encode("cp950")


def set_page_metrics(body, page=None, total=None, count=None):
    text = body.decode("cp950")
    if page is not None:
        text = re.sub(r"(Page:<font[^>]*>\s*)[0-9]+(\s*</font>)",
                      lambda m: m[1] + str(page) + m[2], text, count=1, flags=re.S)
    if total is not None:
        text = re.sub(r"(目前一共有\s*<font[^>]*>\s*)[0-9]+(\s*</font>)",
                      lambda m: m[1] + str(total) + m[2], text, count=1, flags=re.S)
    if count is not None:
        text = re.sub(r"(id=\"lbRecordCount\">)\s*[0-9]+(\s*</span>)",
                      lambda m: m[1] + str(count) + m[2], text, count=1, flags=re.S)
    return text.encode("cp950")


class IlaTests(unittest.TestCase):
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
        source = copy.deepcopy(SOURCES["N-COUNCIL-ILA"])
        session = IlaReplay(steps(overrides))
        return source, IlaAdapter(source, session=session), session

    def run_load(self, overrides=None):
        source, adapter, session = self.adapter(overrides)
        run = load(self.store, source, adapter, runner=source["runner"])
        return run, session

    def test_mapping_two_page_run_postback_fields_and_no_detail_requests(self):
        run, session = self.run_load()
        self.assertEqual((run["status"], run["fetched"], run["changed"]), ("OK", 14, 14), run)
        self.assertFalse(session.steps)
        self.assertEqual([(method, url) for method, url, _ in session.calls],
                         [("GET", ENTRY), ("POST", ENTRY), ("POST", ENTRY)])
        rows = self.store.query("SELECT * FROM records WHERE source_id='N-COUNCIL-ILA' ORDER BY id")
        self.assertEqual(len(rows), 14)
        self.assertEqual(rows[0]["external_id"], "ila:政府提案1150917001")
        self.assertEqual(rows[0]["kind"], "bill_gov")
        self.assertEqual(rows[0]["case_number"], "第20屆第22次臨時會 一般議案 政字第626號")
        self.assertEqual(rows[1]["external_id"], "ila:議員提案1150530006")
        self.assertEqual(rows[1]["kind"], "bill")
        self.assertTrue(rows[1]["title"].startswith("建請縣政府針對冬山鄉林寶春"))
        self.assertTrue(all(r["event_date"] is None for r in rows))
        self.assertTrue(all(r["official_url"] == ENTRY for r in rows))
        self.assertTrue(all(r["authority"] == "宜蘭縣議會" for r in rows))
        self.assertTrue(all(len(r["title"]) <= 300 for r in rows))
        self.assertTrue(all(r["license"] == SOURCES["N-COUNCIL-ILA"]["license"] for r in rows))

    def test_undecodable_cp950_bytes_are_replaced_with_warning(self):
        body = fixture("ila-page2.html")
        prefix_text = "建請縣政府儘速辦理礁溪鄉林美大楓橋上游至得子口橋河道"
        suffix_text = "沿河清理及周邊環境改善，以利排水及維護民眾生命財產安全案。"
        prefix = prefix_text.encode("cp950")
        needle = (prefix_text + suffix_text).encode("cp950")
        pos = body.index(needle)
        body = body[:pos + len(prefix)] + bytes([0x84, 0x40]) + body[pos + len(prefix):]
        run, _ = self.run_load({"p2": body})
        self.assertEqual(run["status"], "OK", run)
        rows = self.store.query("SELECT external_id,title FROM records WHERE source_id='N-COUNCIL-ILA'")
        by_id = {row["external_id"]: row["title"] for row in rows}
        affected_id = "ila:議員提案1150827003"
        self.assertEqual(by_id[affected_id], prefix_text + chr(0xFFFD) + "@" + suffix_text)
        self.assertEqual(len(run["warnings"]), 1)
        self.assertIn("undecodable bytes", run["warnings"][0])
        self.assertIn("decode", run["warnings"][0])
        for external_id, title in by_id.items():
            if external_id != affected_id:
                self.assertNotIn(chr(0xFFFD), title)

    def test_snapshot_page_keys_are_p1_p2(self):
        source, adapter, _ = self.adapter()
        sizes, cursors, cursor = [], [], None
        while True:
            records, cursor = adapter.fetch(source, cursor)
            sizes.append(len(records))
            cursors.append(cursor)
            if cursor is None:
                break
        self.assertEqual(sizes, [10, 4])
        self.assertEqual(cursors, ["p2", None])

    def test_second_sync_is_idempotent(self):
        first, _ = self.run_load()
        self.assertEqual((first["status"], first["changed"]), ("OK", 14), first)
        second, _ = self.run_load()
        self.assertEqual((second["status"], second["changed"], second["rows_written"]), ("OK", 0, 0), second)
        count = self.store.query("SELECT count(*) AS n FROM records WHERE source_id='N-COUNCIL-ILA'")[0]["n"]
        self.assertEqual(count, 14)

    def test_duplicate_across_pages_keeps_first_and_warns(self):
        duplicate = fixture("ila-page2.html")
        first_id = "議員提案1150530006".encode("cp950")
        pos = duplicate.index("Fmotion_instanceOS=".encode("ascii")) + len("Fmotion_instanceOS=")
        end = duplicate.index("&".encode("ascii"), pos)
        duplicate = duplicate[:pos] + first_id + duplicate[end:]
        run, _ = self.run_load({"p2": duplicate})
        self.assertEqual((run["status"], run["fetched"], run["changed"]), ("OK", 13, 13), run)
        self.assertEqual(len(run["warnings"]), 1)
        self.assertIn("duplicate", run["warnings"][0])
        rows = self.store.query("SELECT * FROM records WHERE external_id='ila:議員提案1150530006'")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["case_number"], "第20屆第22次臨時會 一般議案 議字第396號")

    def test_other_source_kind_maps_to_bill_other(self):
        body = fixture("ila-page1.html")
        marker = body.index("id=\"dg\"".encode("ascii"))
        old = "政府提案".encode("cp950")
        pos = body.index(old, marker)
        body = body[:pos] + "其他提案".encode("cp950") + body[pos + len(old):]
        run, _ = self.run_load({"p1": body})
        self.assertEqual(run["status"], "OK", run)
        row = self.store.query("SELECT kind FROM records WHERE external_id='ila:政府提案1150917001'")[0]
        self.assertEqual(row["kind"], "bill_other")

    def test_each_guard_errors_before_any_write(self):
        cases = []
        entry = fixture("ila-entry.html")
        cases.append(("form", {"entry": entry.replace(b'id="Form1"', b'id="Missing"', 1)}, "ILA_POSTBACK_CHAIN_BROKEN"))
        for token in (b"__VIEWSTATE", b"__EVENTVALIDATION"):
            cases.append((token.decode(), {"entry": entry.replace(token, b"REMOVED", 1)}, "ILA_POSTBACK_CHAIN_BROKEN"))
        header = replace_in_table(fixture("ila-page1.html"), "案由", "案由異動")
        cases.append(("header", {"p1": header}, "ILA_HEADER_CHANGED"))
        cells = mutate_first_data_row(fixture("ila-page1.html"),
                                      lambda row: re.sub(r"<td[^>]*>.*?</td>", "", row, count=1, flags=re.S))
        cases.append(("cells", {"p1": cells}, "ILA_ROW_CELL_COUNT"))
        missing_id = mutate_first_data_row(fixture("ila-page1.html"),
                                           lambda row: row.replace("Fmotion_instanceOS=", "MissingOS=", 1))
        cases.append(("missing-id", {"p1": missing_id}, "ILA_ROW_ID_MISSING"))
        wrong_page = set_page_metrics(fixture("ila-page2.html"), page=1)
        cases.append(("wrong-page", {"p2": wrong_page}, "ILA_PAGE_MISMATCH"))
        wrong_total = set_page_metrics(fixture("ila-page1.html"), total=3)
        cases.append(("wrong-total", {"p1": wrong_total}, "ILA_COUNT_MISMATCH"))
        capped = set_page_metrics(fixture("ila-page1.html"), total=1501, count=15001)
        cases.append(("cap", {"p1": capped}, "ILA_COUNT_MISMATCH"))
        short = without_data_row(fixture("ila-page1.html"), 1)
        cases.append(("short-first-page", {"p1": short}, "ILA_PAGE_ROW_COUNT"))
        short_total = without_data_row(fixture("ila-page2.html"), 4)
        cases.append(("row-total", {"p2": short_total}, "ILA_ROW_TOTAL_MISMATCH"))
        for name, overrides, marker in cases:
            with self.subTest(name=name):
                run, _ = self.run_load(overrides)
                self.assertEqual(run["status"], "ERROR", run)
                self.assertIn(marker, run["error"])
                self.assertEqual(run["changed"], 0)
                self.assertEqual(self.store.query("SELECT count(*) AS n FROM records")[0]["n"], 0)
                self.assertEqual(self.store.query("SELECT count(*) AS n FROM sources")[0]["n"], 0)

    def test_document_form_default_is_unchanged_and_capital_form_is_opt_in(self):
        khh = Document(fixture("khh-entry.html").decode("utf-8"))
        self.assertEqual(khh.form(), khh.form("form1"))
        with self.assertRaises(ValueError):
            khh.form("Form1")
        ila = Document(fixture("ila-entry.html").decode("cp950"))
        self.assertIn("__VIEWSTATE", ila.form("Form1"))
        with self.assertRaises(ValueError):
            ila.form()

    def test_cli_wires_ila_adapter(self):
        spec = importlib.util.spec_from_file_location("ila_sync", ROOT / "scripts/national-sync.py")
        cli = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cli)
        self.assertIs(cli.ADAPTERS["ila"], IlaAdapter)
        self.assertEqual(cli.SOURCE_ADAPTERS["N-COUNCIL-ILA"], "ila")


if __name__ == "__main__":
    unittest.main()
