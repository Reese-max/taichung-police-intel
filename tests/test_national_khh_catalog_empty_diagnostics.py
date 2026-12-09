"""Tests that empty Kaohsiung catalog runs report per-step fetch counts."""
import copy
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.khh_catalog import (
    MUNICIPAL_URL, KhhCatalogAdapter, catalog_source)
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

WANG_DEAL_URL = ("https://cissearch.kcc.gov.tw/system/municipalquestion/DealData.aspx"
                 "?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E")
LEE_DEAL_URL = ("https://cissearch.kcc.gov.tw/system/municipalquestion/DealData.aspx"
                "?councilorfullname=%E6%9D%8E%E5%A4%A7%E8%8F%AF")
L1_URL = ("https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx"
          "?councilorfullname=%E6%9D%8E%E5%A4%A7%E8%8F%AF"
          "&meetcode=00000000000000000000000000000001")

MUNICIPAL_PAGE = """<html><body>
<a href="/system/municipalquestion/DealData.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E">王小明</a>
<a href="/system/municipalquestion/DealData.aspx?councilorfullname=%E6%9D%8E%E5%A4%A7%E8%8F%AF">李大華</a>
</body></html>"""

MUNICIPAL_LEE_ONLY = """<html><body>
<a href="/system/municipalquestion/DealData.aspx?councilorfullname=%E6%9D%8E%E5%A4%A7%E8%8F%AF">李大華</a>
</body></html>"""

MUNICIPAL_EMPTY = "<html><body>none</body></html>"

LEE_DEAL_PAGE = """<html><body><table>
<tr><td>115/09/23</td><td><a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E6%9D%8E%E5%A4%A7%E8%8F%AF&amp;meetcode=00000000000000000000000000000001">公報</a></td></tr>
</table></body></html>"""

L1_OTHER_CATEGORY = """<html><body><table>
<tr><td>教育</td><td><a href="/Common/FileDownload.ashx?path=/Upload/Attachment/BulletinDraft/x.pdf">稿</a></td></tr>
</table></body></html>"""

L1_POLICE_CATEGORY = """<html><body><table>
<tr><td>警消衛環</td><td>115/09/23</td><td><a href="/Common/FileDownload.ashx?path=/Upload/Attachment/BulletinDraft/x.pdf">質詢答復譯文稿</a></td></tr>
</table></body></html>"""

class KhhCatalogEmptyDiagnosticsTests(unittest.TestCase):
    def adapter(self, pages, failures=()):
        source = catalog_source(copy.deepcopy(SOURCES["N-COUNCIL-KHH"]))
        adapter = KhhCatalogAdapter(source, session=Mock(headers={}), today=None)

        def fake(url, max_bytes):
            if url in failures:
                raise failures[url]
            return Mock(content=pages[url].encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=fake)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter

    def test_category_filtered_rows_report_counts(self):
        source, adapter = self.adapter(
            pages={MUNICIPAL_URL: MUNICIPAL_PAGE,
                   LEE_DEAL_URL: LEE_DEAL_PAGE,
                   L1_URL: L1_OTHER_CATEGORY},
            failures={WANG_DEAL_URL: ConnectionError("boom")})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertIn(
            "KHH catalog found no 警消衛環 or 市政總質詢 BulletinDraft PDF links; "
            "councilor pages fetched: 1 of 2; "
            "draft pages fetched: 1 of 1; "
            "draft pages with FileDownload links: 1",
            adapter.warnings)

    def test_no_councilor_links_reports_zero_counts(self):
        source, adapter = self.adapter(pages={MUNICIPAL_URL: MUNICIPAL_EMPTY})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertIn(
            "KHH catalog found no 警消衛環 or 市政總質詢 BulletinDraft PDF links; "
            "councilor pages fetched: 0 of 0; "
            "draft pages fetched: 0 of 0; "
            "draft pages with FileDownload links: 0",
            adapter.warnings)

    def test_failed_draft_page_counted_as_not_fetched(self):
        source, adapter = self.adapter(
            pages={MUNICIPAL_URL: MUNICIPAL_LEE_ONLY,
                   LEE_DEAL_URL: LEE_DEAL_PAGE},
            failures={L1_URL: ConnectionError("boom")})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertIn(
            "KHH catalog found no 警消衛環 or 市政總質詢 BulletinDraft PDF links; "
            "councilor pages fetched: 1 of 1; "
            "draft pages fetched: 0 of 1; "
            "draft pages with FileDownload links: 0",
            adapter.warnings)
        self.assertIn("KHH catalog draft page fetch failed: " + L1_URL,
                      adapter.warnings)

    def test_records_found_emit_no_empty_warning(self):
        source, adapter = self.adapter(
            pages={MUNICIPAL_URL: MUNICIPAL_PAGE,
                   LEE_DEAL_URL: LEE_DEAL_PAGE,
                   L1_URL: L1_POLICE_CATEGORY},
            failures={WANG_DEAL_URL: ConnectionError("boom")})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 1)
        self.assertFalse(any(warning.startswith("KHH catalog found no")
                             for warning in adapter.warnings))


if __name__ == "__main__":
    unittest.main()
