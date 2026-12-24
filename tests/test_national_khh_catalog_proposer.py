import copy
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.khh_catalog import (
    CATALOG_SOURCE_ID, MUNICIPAL_URL, KhhCatalogAdapter, catalog_source)
from national.loader import normalize
from national.store import ROOT
from tests.support.khh_form import FORM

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
ANON_DRAFT_NEW = ("https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx"
                  "?meetcode=20250923")

MUNICIPAL_PAGE = "<html><body>" + FORM + """
<a href="/system/municipalquestion/DealData.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E">王小明</a>
<a href="/system/municipalquestion/DealData.aspx?councilorfullname=%E6%9D%8E%E5%A4%A7%E8%8F%AF">李大華</a>
</body></html>"""

WANG_ONLY_MUNICIPAL_PAGE = "<html><body>" + FORM + """
<a href="/system/municipalquestion/DealData.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E">王小明</a>
</body></html>"""

WANG_DEAL_PAGE = """<html><body>
<a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=20240501">第3次</a>
<a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=20250923">第4次</a>
</body></html>"""

LEE_DEAL_PAGE = """<html><body>
<a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E6%9D%8E%E5%A4%A7%E8%8F%AF&amp;meetcode=20250923">第4次</a>
</body></html>"""

ANON_DEAL_PAGE = """<html><body>
<a href="/System/BulletinDraft/Default.aspx?meetcode=20250923">第4次</a>
</body></html>"""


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


class CatalogSourceProposerTests(unittest.TestCase):
    def test_public_fields_gain_proposer_without_mutating_row(self):
        row = SOURCES["N-COUNCIL-KHH"]
        before = copy.deepcopy(row)
        source = catalog_source(row)
        self.assertIn("proposer", source["public_fields"])
        self.assertEqual(row, before)


class KhhCatalogProposerTests(unittest.TestCase):
    def adapter(self, pages=None):
        source = derived_source()
        adapter = KhhCatalogAdapter(source, session=Mock(headers={}))
        made = []

        def fake(url, max_bytes, **post):
            response = Mock(content=(pages or PAGES)[url].encode("utf-8"))
            made.append(response)
            return response

        patcher = patch.object(adapter, "response", side_effect=fake)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter

    def test_fetch_records_carry_page_councilor_as_proposer(self):
        source, adapter = self.adapter()
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 3)
        wang = next(record for record in records if "1140923-wang.pdf" in record["official_url"])
        lee = next(record for record in records if "1140923-lee.pdf" in record["official_url"])
        self.assertEqual(wang["proposer"], "王小明")
        self.assertEqual(lee["proposer"], "李大華")
        for record in records:
            normalized = normalize(source, record)
            self.assertEqual(normalized["proposer"], record["proposer"])
            self.assertEqual(normalized["source_id"], CATALOG_SOURCE_ID)

    def test_shared_pdf_lists_both_councilors_in_first_seen_order(self):
        pages = dict(PAGES)
        pages[WANG_DRAFT_NEW] = draft_page("1140923-shared.pdf")
        pages[LEE_DRAFT_NEW] = draft_page("1140923-shared.pdf")
        source, adapter = self.adapter(pages)
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 2)
        shared = next(record for record in records if "1140923-shared.pdf" in record["official_url"])
        self.assertEqual(shared["proposer"], "王小明、李大華")
        for record in records:
            self.assertEqual(normalize(source, record)["proposer"], record["proposer"])

    def test_draft_page_without_councilor_yields_no_proposer_key(self):
        pages = {
            MUNICIPAL_URL: WANG_ONLY_MUNICIPAL_PAGE,
            WANG_DEAL_URL: ANON_DEAL_PAGE,
            ANON_DRAFT_NEW: draft_page("1140923-anon.pdf"),
        }
        source, adapter = self.adapter(pages)
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 1)
        self.assertIn("1140923-anon.pdf", records[0]["official_url"])
        self.assertNotIn("proposer", records[0])


if __name__ == "__main__":
    unittest.main()
