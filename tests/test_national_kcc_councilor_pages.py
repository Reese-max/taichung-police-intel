"""Tests for listing Kaohsiung cissearch municipal-question councilor pages."""
import unittest

from national.kcc_bulletin import list_councilor_pages


PAGE_HTML = (
    '<a href="/system/municipalquestion/DealData.aspx?councilorfullname='
    '%E7%8E%8B%E5%B0%8F%E6%98%8E">王小明</a>'
    "<a href='System/MunicipalQuestion/DealData.aspx?councilorfullname="
    "%E6%9D%8E%E5%A4%A7%E8%8F%AF&amp;x=1'>李大華</a>"
    '<a href="/system/municipalquestion/DealData.aspx?councilorfullname='
    '%E7%8E%8B%E5%B0%8F%E6%98%8E">王小明</a>'
    '<a href="https://example.com/system/municipalquestion/DealData.aspx'
    '?councilorfullname=abc">x</a>'
    '<a href="/system/municipalquestion/DealData.aspx?councilorfullname=">'
    "empty</a>"
    '<a href="/System/BulletinDraft/Default.aspx?councilorfullname=abc'
    '&amp;meetcode=1">draft</a>'
    '<a href="/system/municipalquestion/DealData.aspx?councilorfullname='
    'abcdefghijklmnopqrstu">toolong</a>'
)


class ListCouncilorPagesTests(unittest.TestCase):
    def setUp(self):
        self.results = list_councilor_pages(PAGE_HTML)

    def test_keeps_valid_councilor_pages_only(self):
        self.assertEqual(len(self.results), 2)

    def test_first_item_fields(self):
        self.assertEqual(
            self.results[0],
            {
                "councilor": "王小明",
                "url": "https://cissearch.kcc.gov.tw/system/municipalquestion/"
                "DealData.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E",
            },
        )
        self.assertEqual(set(self.results[0].keys()), {"councilor", "url"})

    def test_second_item_fields(self):
        self.assertEqual(self.results[1]["councilor"], "李大華")
        self.assertEqual(
            self.results[1]["url"],
            "https://cissearch.kcc.gov.tw/System/MunicipalQuestion/"
            "DealData.aspx?councilorfullname=%E6%9D%8E%E5%A4%A7%E8%8F%AF&x=1",
        )

    def test_empty_and_non_str(self):
        self.assertEqual(list_councilor_pages(""), [])
        with self.assertRaises(ValueError):
            list_councilor_pages(None)


if __name__ == "__main__":
    unittest.main()
