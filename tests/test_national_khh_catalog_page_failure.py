"""Tests that one failed Kaohsiung catalog page keeps the rest of the run."""
import copy
import json
import unittest
from unittest.mock import Mock, patch

from intel_v2 import http_fetch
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


class KhhCatalogPageFailureTests(unittest.TestCase):
    def adapter(self, failures=()):
        source = catalog_source(copy.deepcopy(SOURCES["N-COUNCIL-KHH"]))
        adapter = KhhCatalogAdapter(source, session=Mock(headers={}), today=None)

        def fake(url, max_bytes, **post):
            if url in failures:
                raise failures[url]
            return Mock(content=PAGES[url].encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=fake)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter

    def test_failed_councilor_page_keeps_other_councilor(self):
        source, adapter = self.adapter(
            failures={WANG_DEAL_URL: ConnectionError("boom")})
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 1)
        self.assertIn("shared-a.pdf", records[0]["official_url"])
        self.assertEqual(records[0]["proposer"], "李大華")
        self.assertIn("KHH catalog councilor page fetch failed: "
                      + WANG_DEAL_URL, adapter.warnings)

    def test_failed_draft_page_keeps_other_drafts(self):
        source, adapter = self.adapter(
            failures={W2_URL: ConnectionError("boom")})
        records, _ = adapter.fetch(source, None)
        shared = next(record for record in records
                      if "shared-a.pdf" in record["official_url"])
        self.assertEqual(shared["proposer"], "王小明、李大華")
        self.assertFalse(any("b.pdf" in record["official_url"]
                             for record in records))
        self.assertIn("KHH catalog draft page fetch failed: " + W2_URL,
                      adapter.warnings)

    def test_failed_municipal_page_raises(self):
        source, adapter = self.adapter(
            failures={MUNICIPAL_URL: ConnectionError("boom")})
        with self.assertRaises(ConnectionError):
            adapter.fetch(source, None)

    def test_robots_disallowed_still_raises(self):
        source, adapter = self.adapter(
            failures={LEE_DEAL_URL: http_fetch.RobotsDisallowed("x")})
        with self.assertRaises(http_fetch.RobotsDisallowed):
            adapter.fetch(source, None)


if __name__ == "__main__":
    unittest.main()
