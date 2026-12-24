import copy
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.khh_catalog import (
    MUNICIPAL_URL, KhhCatalogAdapter, catalog_source)
from national.kcc_bulletin import draft_page_dates
from national.store import ROOT
from tests.support.khh_form import FORM

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

WANG_DEAL_URL = ("https://cissearch.kcc.gov.tw/system/municipalquestion/DealData.aspx"
                 "?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E")
DRAFT_OLD_URL = ("https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx"
                 "?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E"
                 "&meetcode=FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF")
DRAFT_NEW_URL = ("https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx"
                 "?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E"
                 "&meetcode=00000000000000000000000000000001")

DATES_PAGE = """<html><body><table>
<tr><td>113/05/01</td><td><a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF">公報</a></td></tr>
<tr><td>115/09/23</td><td><a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=00000000000000000000000000000001">公報</a></td></tr>
<tr><td>115/13/40</td><td><a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA">公報</a></td></tr>
</table>
<a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB">公報</a>
</body></html>"""

MUNICIPAL_PAGE = "<html><body>" + FORM + """
<a href="/system/municipalquestion/DealData.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E">王小明</a>
</body></html>"""

WANG_DEAL_PAGE = """<html><body><table>
<tr><td>113/05/01</td><td><a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF">公報</a></td></tr>
<tr><td>115/09/23</td><td><a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=00000000000000000000000000000001">公報</a></td></tr>
</table></body></html>"""


def draft_page(filename, date_text):
    return ("<html><body><table><tr><td>警消衛環</td><td>" + date_text + "</td>"
            '<td><a href="/Common/FileDownload.ashx?path=/Upload/Attachment/BulletinDraft/'
            + filename + '">質詢答復譯文稿</a></td></tr></table></body></html>')


PAGES = {
    MUNICIPAL_URL: MUNICIPAL_PAGE,
    WANG_DEAL_URL: WANG_DEAL_PAGE,
    DRAFT_OLD_URL: draft_page("old.pdf", "113/05/01"),
    DRAFT_NEW_URL: draft_page("new.pdf", "115/09/23"),
}


class DraftPageDatesTests(unittest.TestCase):
    def test_maps_row_dates_to_draft_links(self):
        self.assertEqual(draft_page_dates(DATES_PAGE), {
            DRAFT_OLD_URL: "2024-05-01",
            DRAFT_NEW_URL: "2026-09-23",
        })

    def test_empty_and_non_string(self):
        self.assertEqual(draft_page_dates(""), {})
        with self.assertRaises(ValueError):
            draft_page_dates(None)


class KhhCatalogDateOrderTests(unittest.TestCase):
    def test_newest_dated_draft_page_wins_over_meetcode_sort(self):
        source = catalog_source(copy.deepcopy(SOURCES["N-COUNCIL-KHH"]))
        adapter = KhhCatalogAdapter(source, session=Mock(headers={}))

        def fake(url, max_bytes, **post):
            return Mock(content=PAGES[url].encode("utf-8"))

        with patch.object(adapter, "response", side_effect=fake) as mock_response:
            with patch.object(KhhCatalogAdapter, "MAX_DRAFT_PAGES", 1):
                records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 1)
        self.assertIn("new.pdf", records[0]["official_url"])
        requested = [call.args[0] for call in mock_response.call_args_list]
        self.assertEqual(requested, [MUNICIPAL_URL, MUNICIPAL_URL, WANG_DEAL_URL, DRAFT_NEW_URL])


if __name__ == "__main__":
    unittest.main()
