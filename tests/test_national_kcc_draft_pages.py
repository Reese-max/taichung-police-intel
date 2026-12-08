"""Tests for listing Kaohsiung cissearch BulletinDraft listing-page links."""
import unittest

from national.kcc_bulletin import list_draft_pages


PAGE_HTML = (
    '<a href="/System/BulletinDraft/Default.aspx?councilorfullname='
    '%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=20250923">公報</a>'
    "<a href='system/bulletindraft/default.aspx?meetcode=A123'>譯文稿</a>"
    '<a href="/System/BulletinDraft/Default.aspx?councilorfullname='
    '%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=20250923">公報</a>'
    '<a href="https://example.com/System/BulletinDraft/Default.aspx'
    '?meetcode=1">x</a>'
    '<a href="/System/BulletinDraft/Default.aspx?councilorfullname=abc">'
    "no code</a>"
    '<a href="/System/BulletinDraft/Default.aspx?meetcode=1;drop">bad</a>'
    '<a href="/system/municipalquestion/DealData.aspx?councilorfullname=abc'
    '&amp;meetcode=1">deal</a>'
)


class ListDraftPagesTests(unittest.TestCase):
    def setUp(self):
        self.results = list_draft_pages(PAGE_HTML)

    def test_keeps_valid_draft_pages_only(self):
        self.assertEqual(len(self.results), 2)

    def test_first_item_fields(self):
        self.assertEqual(
            self.results[0],
            {
                "councilor": "王小明",
                "meetcode": "20250923",
                "url": "https://cissearch.kcc.gov.tw/System/BulletinDraft/"
                "Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E"
                "&meetcode=20250923",
            },
        )
        self.assertEqual(
            set(self.results[0].keys()), {"councilor", "meetcode", "url"}
        )

    def test_second_item_fields(self):
        self.assertEqual(
            self.results[1],
            {
                "councilor": None,
                "meetcode": "A123",
                "url": "https://cissearch.kcc.gov.tw/system/bulletindraft/"
                "default.aspx?meetcode=A123",
            },
        )

    def test_empty_and_non_str(self):
        self.assertEqual(list_draft_pages(""), [])
        with self.assertRaises(ValueError):
            list_draft_pages(None)


if __name__ == "__main__":
    unittest.main()
