import copy
import importlib.util
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.khh_catalog import (
    CATALOG_SOURCE_ID, MUNICIPAL_URL, KhhCatalogAdapter, catalog_source)
from national.loader import normalize
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

WANG_DEAL_URL = ("https://cissearch.kcc.gov.tw/system/municipalquestion/DealData.aspx"
                 "?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E")
LEE_DEAL_URL = ("https://cissearch.kcc.gov.tw/system/municipalquestion/DealData.aspx"
                "?councilorfullname=%E6%9D%8E%E5%A4%A7%E8%8F%AF")
WANG_DRAFT_OLD = ("https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx"
                  "?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&meetcode=20240501")
WANG_DRAFT_NEW = ("https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx"
                  "?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&meetcode=20250923")
LEE_DRAFT_NEW = ("https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx"
                 "?councilorfullname=%E6%9D%8E%E5%A4%A7%E8%8F%AF&meetcode=20250923")

MUNICIPAL_PAGE = """<html><body>
<a href="/system/municipalquestion/DealData.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E">王小明</a>
<a href="/system/municipalquestion/DealData.aspx?councilorfullname=%E6%9D%8E%E5%A4%A7%E8%8F%AF">李大華</a>
</body></html>"""

WANG_DEAL_PAGE = """<html><body>
<a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=20240501">第3次</a>
<a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=20250923">第4次</a>
</body></html>"""

LEE_DEAL_PAGE = """<html><body>
<a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E6%9D%8E%E5%A4%A7%E8%8F%AF&amp;meetcode=20250923">第4次</a>
</body></html>"""

EMPTY_MUNICIPAL_PAGE = "<html><body><a href=\"/system/other.aspx\">無議員連結</a></body></html>"


def draft_page(filename):
    return ("<html><body><table><tr><td>警消衛環</td><td>114/09/23</td>"
            '<td><a href="/Common/FileDownload.ashx?path=/Upload/Attachment/BulletinDraft/'
            + filename + '">質詢答復譯文稿</a></td></tr></table></body></html>')


PAGES = {
    MUNICIPAL_URL: MUNICIPAL_PAGE,
    WANG_DEAL_URL: WANG_DEAL_PAGE,
    LEE_DEAL_URL: LEE_DEAL_PAGE,
    WANG_DRAFT_OLD: draft_page("1140501-wang.pdf"),
    WANG_DRAFT_NEW: draft_page("1140923-wang.pdf"),
    LEE_DRAFT_NEW: draft_page("1140923-lee.pdf"),
}


def derived_source():
    return catalog_source(copy.deepcopy(SOURCES["N-COUNCIL-KHH"]))


class CatalogSourceTests(unittest.TestCase):
    def test_derives_registry_row(self):
        row = SOURCES["N-COUNCIL-KHH"]
        before = copy.deepcopy(row)
        source = catalog_source(row)
        self.assertEqual(source["national_source_id"], CATALOG_SOURCE_ID)
        self.assertEqual(source["endpoints"], [MUNICIPAL_URL])
        self.assertEqual(source["scope"], {"jurisdiction": "高雄市", "refresh_days": 1})
        self.assertIsNone(source["known_bill_count"])
        self.assertIsNone(source["capacity_estimate_mb"])
        self.assertEqual(row, before)

    def test_rejects_other_rows(self):
        with self.assertRaises(ValueError):
            catalog_source(SOURCES["N-COUNCIL-TXG"])
        with self.assertRaises(ValueError):
            catalog_source(None)


class KhhCatalogAdapterTests(unittest.TestCase):
    def adapter(self, pages=None):
        source = derived_source()
        adapter = KhhCatalogAdapter(source, session=Mock(headers={}))
        made = []

        def fake(url, max_bytes):
            response = Mock(content=(pages or PAGES)[url].encode("utf-8"))
            made.append(response)
            return response

        patcher = patch.object(adapter, "response", side_effect=fake)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response, made

    def test_fetch_walks_councilors_then_draft_pages(self):
        source, adapter, mock_response, made = self.adapter()
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 3)
        for record in records:
            self.assertEqual(record["kind"], "council_transcript")
            self.assertEqual(record["case_number"], "質詢答復譯文稿（警消衛環）")
            self.assertEqual(record["event_date"], "2025-09-23")
            self.assertEqual(normalize(source, record)["source_id"], CATALOG_SOURCE_ID)
        requested = [call.args[0] for call in mock_response.call_args_list]
        self.assertEqual(requested, [MUNICIPAL_URL, WANG_DEAL_URL, LEE_DEAL_URL,
                                     WANG_DRAFT_NEW, LEE_DRAFT_NEW, WANG_DRAFT_OLD])
        for response in made:
            response.close.assert_called_once_with()

    def test_draft_page_cap(self):
        source, adapter, mock_response, _ = self.adapter()
        with patch.object(KhhCatalogAdapter, "MAX_DRAFT_PAGES", 1):
            records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 1)
        self.assertIn("1140923-wang.pdf", records[0]["official_url"])
        self.assertEqual(mock_response.call_count, 4)

    def test_empty_municipal_page_warns_and_returns_no_records(self):
        pages = dict(PAGES)
        pages[MUNICIPAL_URL] = EMPTY_MUNICIPAL_PAGE
        source, adapter, mock_response, _ = self.adapter(pages)
        records, cursor = adapter.fetch(source, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertTrue(adapter.warnings)
        self.assertEqual(mock_response.call_count, 1)

    def test_resume_cursor_is_rejected(self):
        source, adapter, _, _ = self.adapter()
        with self.assertRaises(ValueError):
            adapter.fetch(source, "x")

    def test_read_rejects_paths_outside_allowlist(self):
        source, adapter, mock_response, _ = self.adapter()
        with self.assertRaises(ValueError):
            adapter._read("https://cissearch.kcc.gov.tw/System/Proposal/Default_RWD.aspx")
        mock_response.assert_not_called()

    def test_cli_wires_khh_cat_adapter(self):
        spec = importlib.util.spec_from_file_location("khh_cat_sync", ROOT / "scripts/national-sync.py")
        cli = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cli)
        self.assertEqual(cli.SOURCE_ADAPTERS["N-COUNCIL-KHH-CAT"], "khh_cat")
        self.assertEqual(cli.ADAPTERS["khh_cat"].__name__, "KhhCatalogAdapter")


if __name__ == "__main__":
    unittest.main()
