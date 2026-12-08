"""Tests for listing ntpbook session books and deriving annex PDF years."""
import unittest

from national.ntp_annex import annex_year, list_annex_books


PAGE_HTML = (
    '<a href="/Home/BookAgenda?cBookMdslID=496A0400-7CF8-4D46-819B-32BBE1753A02">'
    "第4屆第8次定期會</a>"
    "<a href='Home/BookAnnex?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02'>"
    "附錄</a>"
    '<a href="/Home/BookAgenda?cBookMdslID=11111111-2222-3333-4444-555555555555'
    '&amp;x=1"><span>第 3 屆第 1 次</span>定期會</a>'
    '<a href="/Home/BookAgenda?cBookMdslID=1">bad id</a>'
    '<a href="https://example.com/Home/BookAgenda?cBookMdslID='
    '11111111-2222-3333-4444-666666666666">x</a>'
    '<a href="/Home/BookAgenda?cBookMdslID=11111111-2222-3333-4444-777777777777">'
    "臨時會</a>"
    '<a href="/Mam/BookAnnex/202108/a.pdf">書面質詢</a>'
)


class ListAnnexBooksTests(unittest.TestCase):
    def setUp(self):
        self.results = list_annex_books(PAGE_HTML)

    def test_collects_session_links_in_order(self):
        self.assertEqual(len(self.results), 3)
        self.assertEqual(
            [item["book_id"] for item in self.results],
            [
                "496a0400-7cf8-4d46-819b-32bbe1753a02",
                "11111111-2222-3333-4444-555555555555",
                "11111111-2222-3333-4444-777777777777",
            ],
        )

    def test_first_item_fields(self):
        self.assertEqual(
            self.results[0],
            {
                "book_id": "496a0400-7cf8-4d46-819b-32bbe1753a02",
                "label": "第4屆第8次定期會",
                "term": 4,
                "session": 8,
                "annex_url": "https://ntpbook.ntp.gov.tw/Home/BookAnnex"
                "?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02",
            },
        )

    def test_nested_label_and_whitespace(self):
        item = self.results[1]
        self.assertEqual(item["label"], "第3屆第1次定期會")
        self.assertEqual(item["term"], 3)
        self.assertEqual(item["session"], 1)

    def test_label_without_term_session(self):
        item = self.results[2]
        self.assertEqual(item["label"], "臨時會")
        self.assertIsNone(item["term"])
        self.assertIsNone(item["session"])

    def test_empty_page(self):
        self.assertEqual(list_annex_books(""), [])

    def test_non_str_input(self):
        with self.assertRaises(ValueError):
            list_annex_books(None)


class AnnexYearTests(unittest.TestCase):
    def test_same_month(self):
        self.assertEqual(
            annex_year(
                "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/x.pdf", "08-03"
            ),
            2021,
        )

    def test_earlier_month(self):
        self.assertEqual(
            annex_year(
                "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/x.pdf", "07-30"
            ),
            2021,
        )

    def test_no_month_day(self):
        self.assertEqual(
            annex_year("https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/x.pdf", None),
            2021,
        )

    def test_december_question_uploaded_in_january(self):
        self.assertEqual(
            annex_year(
                "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202201/x.pdf", "12-20"
            ),
            2021,
        )

    def test_invalid_folder_month(self):
        self.assertIsNone(
            annex_year(
                "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202113/x.pdf", "01-01"
            )
        )

    def test_non_annex_path(self):
        self.assertIsNone(
            annex_year("https://ntpbook.ntp.gov.tw/other/x.pdf", "01-01")
        )

    def test_non_str_url(self):
        with self.assertRaises(ValueError):
            annex_year(None, None)

    def test_non_str_month_day(self):
        with self.assertRaises(ValueError):
            annex_year(
                "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/x.pdf", 803
            )


if __name__ == "__main__":
    unittest.main()
