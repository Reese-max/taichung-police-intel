"""Tests that a Kaohsiung meeting's councilor pages are fetched together."""
import copy
from datetime import date
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.khh_catalog import (
    MUNICIPAL_URL, KhhCatalogAdapter, catalog_source)
from national.store import ROOT
from tests.support.khh_form import FORM

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

WANG_DEAL_URL = ("https://cissearch.kcc.gov.tw/system/municipalquestion/DealData.aspx"
                 "?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E")
LEE_DEAL_URL = ("https://cissearch.kcc.gov.tw/system/municipalquestion/DealData.aspx"
                "?councilorfullname=%E6%9D%8E%E5%A4%A7%E8%8F%AF")
W1_URL = ("https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx"
          "?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E"
          "&meetcode=00000000000000000000000000000001")
L1_URL = ("https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx"
          "?councilorfullname=%E6%9D%8E%E5%A4%A7%E8%8F%AF"
          "&meetcode=00000000000000000000000000000001")
W2_URL = ("https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx"
          "?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E"
          "&meetcode=00000000000000000000000000000002")

MUNICIPAL_PAGE = "<html><body>" + FORM + """
<a href="/system/municipalquestion/DealData.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E">王小明</a>
<a href="/system/municipalquestion/DealData.aspx?councilorfullname=%E6%9D%8E%E5%A4%A7%E8%8F%AF">李大華</a>
</body></html>"""

WANG_DEAL_PAGE = """<html><body><table>
<tr><td>115/09/23</td><td><a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=00000000000000000000000000000001">公報</a></td></tr>
<tr><td>114/09/23</td><td><a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=00000000000000000000000000000002">公報</a></td></tr>
</table></body></html>"""

LEE_DEAL_PAGE = """<html><body><table>
<tr><td>115/09/23</td><td><a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E6%9D%8E%E5%A4%A7%E8%8F%AF&amp;meetcode=00000000000000000000000000000001">公報</a></td></tr>
</table></body></html>"""


def draft_page(filename, date_text):
    return ("<html><body><table><tr><td>警消衛環</td><td>" + date_text + "</td>"
            '<td><a href="/Common/FileDownload.ashx?path=/Upload/Attachment/BulletinDraft/'
            + filename + '">質詢答復譯文稿</a></td></tr></table></body></html>')


PAGES = {
    MUNICIPAL_URL: MUNICIPAL_PAGE,
    WANG_DEAL_URL: WANG_DEAL_PAGE,
    LEE_DEAL_URL: LEE_DEAL_PAGE,
    W1_URL: draft_page("shared-a.pdf", "115/09/23"),
    L1_URL: draft_page("shared-a.pdf", "115/09/23"),
    W2_URL: draft_page("b.pdf", "114/09/23"),
}


class KhhCatalogMeetingWindowTests(unittest.TestCase):
    def adapter(self, today=None):
        source = catalog_source(copy.deepcopy(SOURCES["N-COUNCIL-KHH"]))
        adapter = KhhCatalogAdapter(source, session=Mock(headers={}), today=today)

        def fake(url, max_bytes, **post):
            return Mock(content=PAGES[url].encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=fake)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    def fetch(self, source, adapter):
        with patch.object(KhhCatalogAdapter, "MAX_DRAFT_PAGES", 1), \
                patch.object(KhhCatalogAdapter, "ROTATION_DRAFT_PAGES", 1):
            return adapter.fetch(source, None)

    def requested(self, mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def test_newest_cut_keeps_whole_meeting(self):
        source, adapter, mock_response = self.adapter()
        records, cursor = self.fetch(source, adapter)
        self.assertIsNone(cursor)
        self.assertEqual(self.requested(mock_response),
                         [MUNICIPAL_URL, MUNICIPAL_URL, WANG_DEAL_URL, LEE_DEAL_URL,
                          W1_URL, L1_URL])
        self.assertEqual(len(records), 1)
        self.assertIn("shared-a.pdf", records[0]["official_url"])
        self.assertEqual(records[0]["proposer"], "王小明、李大華")

    def test_rotation_window_pulls_in_rest_of_meeting(self):
        source, adapter, mock_response = self.adapter(today=date.fromordinal(301))
        records, _ = self.fetch(source, adapter)
        self.assertEqual(self.requested(mock_response)[4:],
                         [W1_URL, W2_URL, L1_URL])
        self.assertFalse(any(
            warning.startswith("KHH catalog draft page cap reached")
            for warning in adapter.warnings))
        shared = next(record for record in records
                      if "shared-a.pdf" in record["official_url"])
        self.assertEqual(shared["proposer"], "王小明、李大華")

    def test_rotation_window_without_split_keeps_warning(self):
        source, adapter, mock_response = self.adapter(today=date.fromordinal(300))
        self.fetch(source, adapter)
        self.assertEqual(self.requested(mock_response)[4:], [W1_URL, L1_URL])
        self.assertIn("KHH catalog draft page cap reached: kept 2 of 3 "
                      "(rotation window 1 of 2)", adapter.warnings)


if __name__ == "__main__":
    unittest.main()
