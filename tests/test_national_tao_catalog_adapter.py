import copy
import importlib.util
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.tao_catalog import (
    CATALOG_SOURCE_ID, MEETING_URL, PREVIOUS_TERM_URL, TaoCatalogAdapter, catalog_source)
from national.loader import normalize
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PAGE = """<html><body>
<a href="/upload/41/2026092314112461917第20次會議：警察局工作報告及說明.pdf">警察局工作報告</a>
<a href="/upload/41/20260601093000000市政總質詢第3次.pdf">市政總質詢</a>
<a href="/upload/41/20260602000000000教育局工作報告.pdf">教育局工作報告</a>
</body></html>"""

EMPTY_PAGE = "<html><body><a href=\"/TC/other.aspx\">無 PDF</a></body></html>"


def derived_source():
    return catalog_source(copy.deepcopy(SOURCES["N-COUNCIL-TAO"]))


class CatalogSourceTests(unittest.TestCase):
    def test_derives_registry_row(self):
        row = SOURCES["N-COUNCIL-TAO"]
        before = copy.deepcopy(row)
        source = catalog_source(row)
        self.assertEqual(source["national_source_id"], CATALOG_SOURCE_ID)
        self.assertEqual(source["endpoints"],
                         ["https://www.tycc.gov.tw/TC/meeting.aspx?mid=41"])
        self.assertEqual(source["robots"]["status"], "NO_ROBOTS_RESOURCE")
        self.assertEqual(source["robots"]["absent_when_redirect_to"],
                         "https://www.tycc.gov.tw/TC/404.html")
        self.assertEqual(source["scope"], {"jurisdiction": "桃園市", "refresh_days": 1})
        self.assertEqual(source["runner"], "xisx-pc")
        self.assertEqual(row, before)

    def test_rejects_other_rows(self):
        with self.assertRaises(ValueError):
            catalog_source(SOURCES["N-COUNCIL-TXG"])
        with self.assertRaises(ValueError):
            catalog_source(None)


class TaoCatalogAdapterTests(unittest.TestCase):
    def adapter(self, page=PAGE):
        source = derived_source()
        adapter = TaoCatalogAdapter(source, session=Mock(headers={}))
        response = Mock(content=page.encode("utf-8"))
        patcher = patch.object(adapter, "response", return_value=response)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response, response

    def test_fetch_emits_catalog_records(self):
        source, adapter, mock_response, response = self.adapter()
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 2)
        police, interpellation = records
        self.assertEqual(police["kind"], "council_transcript")
        self.assertEqual(police["case_number"], "警察局工作報告及說明")
        self.assertEqual(police["event_date"], "2026-09-23")
        self.assertEqual(interpellation["case_number"], "市政總質詢")
        self.assertEqual(interpellation["event_date"], "2026-06-01")
        for record in records:
            normalized = normalize(source, record)
            self.assertEqual(normalized["source_id"], CATALOG_SOURCE_ID)
        mock_response.assert_called_once()
        self.assertEqual(mock_response.call_args.args[0], MEETING_URL)
        response.close.assert_called_once_with()

    def test_empty_page_warns_and_returns_no_records(self):
        source, adapter, _, _ = self.adapter(page=EMPTY_PAGE)
        records, cursor = adapter.fetch(source, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertTrue(adapter.warnings)

    def test_new_term_without_pdfs_reads_previous_term(self):
        source, adapter, mock_response, _ = self.adapter()
        other = '<a href="/upload/41/20270105000000000第1次會議：教育局工作報告.pdf">x</a>'
        for newest in ("<p>目前並無相關資料!!</p>", other):
            pages = {MEETING_URL: newest, PREVIOUS_TERM_URL: PAGE}
            mock_response.side_effect = lambda url, **_: Mock(content=pages[url].encode("utf-8"))
            records, _ = adapter.fetch(source, None)
            self.assertEqual(len(records), 2)
            self.assertEqual(adapter.warnings, [
                "TAO newest council term listed no police PDFs; read the previous term"])

    def test_previous_term_police_pdfs_on_second_page(self):
        source, adapter, mock_response, _ = self.adapter()
        page1 = (
            '<a href="/upload/41/20261201000000000第1次會議紀錄.pdf">x</a>'
            '<a href="/upload/41/2026120200000000005.審查三讀議案及一般議案(警政衛生小組).pdf">x</a>')
        page2 = PREVIOUS_TERM_URL.replace("pn=1&", "pn=2&")
        pages = {
            MEETING_URL: "<p>目前並無相關資料!!</p>",
            PREVIOUS_TERM_URL: page1,
            page2: PAGE,
        }
        requested = []

        def respond(url, **_):
            requested.append(url)
            return Mock(content=pages[url].encode("utf-8"))

        mock_response.side_effect = respond
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 2)
        self.assertEqual(requested, [MEETING_URL, PREVIOUS_TERM_URL, page2])
        self.assertEqual(adapter.warnings, [
            "TAO newest council term listed no police PDFs; read the previous term"])

    def test_newest_term_with_only_committee_reviews_reads_previous_term(self):
        source, adapter, mock_response, _ = self.adapter()
        committee = ('<a href="/upload/41/2026120200000000005.審查三讀議案及一般議案'
                     '(警政衛生小組).pdf">x</a>')
        pages = {MEETING_URL: committee, PREVIOUS_TERM_URL: PAGE}
        mock_response.side_effect = lambda url, **_: Mock(content=pages[url].encode("utf-8"))
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 2)

    def test_renamed_police_pdf_on_previous_term_does_not_continue(self):
        source, adapter, mock_response, _ = self.adapter()
        renamed = '<a href="/upload/41/20261201000000000第1次會議：警政工作報告.pdf">x</a>'
        page2 = PREVIOUS_TERM_URL.replace("pn=1&", "pn=2&")
        pages = {
            MEETING_URL: "<p>目前並無相關資料!!</p>",
            PREVIOUS_TERM_URL: renamed,
            page2: PAGE,
        }
        requested = []

        def respond(url, **_):
            requested.append(url)
            return Mock(content=pages[url].encode("utf-8"))

        mock_response.side_effect = respond
        self.assertEqual(adapter.fetch(source, None), ([], None))
        self.assertEqual(requested, [MEETING_URL, PREVIOUS_TERM_URL])

    def test_stops_after_previous_term_pages(self):
        source, adapter, mock_response, _ = self.adapter()
        minutes = '<a href="/upload/41/20261201000000000第1次會議紀錄.pdf">x</a>'
        pages = {MEETING_URL: "<p>目前並無相關資料!!</p>"}
        for pn in range(1, 4):
            pages[PREVIOUS_TERM_URL.replace("pn=1&", f"pn={pn}&")] = minutes
        requested = []

        def respond(url, **_):
            requested.append(url)
            return Mock(content=pages[url].encode("utf-8"))

        mock_response.side_effect = respond
        self.assertEqual(adapter.fetch(source, None), ([], None))
        self.assertEqual(len(requested), 4)

    def test_broken_or_renamed_list_does_not_fall_back(self):
        source, adapter, mock_response, _ = self.adapter()
        renamed = '<a href="/upload/41/20270105000000000第1次會議：警政工作報告.pdf">x</a>'
        for newest in ("<html>Server busy</html>", renamed):
            pages = {MEETING_URL: newest, PREVIOUS_TERM_URL: PAGE}
            mock_response.side_effect = lambda url, **_: Mock(content=pages[url].encode("utf-8"))
            self.assertEqual(adapter.fetch(source, None), ([], None))

    def test_resume_cursor_is_rejected(self):
        source, adapter, _, _ = self.adapter()
        with self.assertRaises(ValueError):
            adapter.fetch(source, "2026-01-01")

    def test_cli_wires_tao_cat_adapter(self):
        spec = importlib.util.spec_from_file_location("tao_cat_sync", ROOT / "scripts/national-sync.py")
        cli = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cli)
        self.assertEqual(cli.SOURCE_ADAPTERS["N-COUNCIL-TAO-CAT"], "tao_cat")
        self.assertEqual(cli.ADAPTERS["tao_cat"].__name__, "TaoCatalogAdapter")


if __name__ == "__main__":
    unittest.main()
