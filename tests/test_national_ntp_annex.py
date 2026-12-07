"""Tests for listing New Taipei BookAnnex written-interpellation PDF links."""
import unittest

from national.ntp_annex import list_written_interpellation_pdfs


PAGE_HTML = (
    '<a href="/Mam/BookAnnex/202108/01afc4aa-1960-4ac7-976f-383fa0d59e1d.pdf">'
    "8月3日王議員明哲個人書面質詢及答復</a>"
    "<a href='Mam/BookAnnex/202108/aaaa.PDF'><span>10月12日</span>\n"
    " 李議員坤城個人書面質詢及答覆</a>"
    '<a href="/Mam/BookAnnex/202108/01afc4aa-1960-4ac7-976f-383fa0d59e1d.pdf">'
    "王議員明哲個人書面質詢（續）</a>"
    '<a href="/Mam/BookAnnex/202108/bbbb.pdf">市政總質詢順序表</a>'
    '<a href="https://example.com/Mam/BookAnnex/x.pdf">'
    "9月1日陳議員某某個人書面質詢</a>"
    '<a href="/Home/BookAgenda?cBookMdslID=1">書面質詢</a>'
    '<a href="/Mam/BookAnnex/202108/cccc.pdf">13月40日書面質詢彙編</a>'
)


class ListWrittenInterpellationPdfsTests(unittest.TestCase):
    def setUp(self):
        self.results = list_written_interpellation_pdfs(PAGE_HTML)

    def test_keeps_only_written_interpellation_pdfs(self):
        self.assertEqual(len(self.results), 3)
        self.assertEqual(
            [item["url"] for item in self.results],
            [
                "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/"
                "01afc4aa-1960-4ac7-976f-383fa0d59e1d.pdf",
                "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/aaaa.PDF",
                "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/cccc.pdf",
            ],
        )

    def test_first_item_fields(self):
        self.assertEqual(
            self.results[0],
            {
                "title": "8月3日王議員明哲個人書面質詢及答復",
                "councilor": "王明哲",
                "month_day": "08-03",
                "has_reply": True,
                "url": "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/"
                "01afc4aa-1960-4ac7-976f-383fa0d59e1d.pdf",
            },
        )

    def test_relative_link_and_nested_text(self):
        item = self.results[1]
        self.assertEqual(item["title"], "10月12日李議員坤城個人書面質詢及答覆")
        self.assertEqual(item["councilor"], "李坤城")
        self.assertEqual(item["month_day"], "10-12")
        self.assertTrue(item["has_reply"])

    def test_invalid_date_and_no_councilor(self):
        item = self.results[2]
        self.assertIsNone(item["councilor"])
        self.assertIsNone(item["month_day"])
        self.assertFalse(item["has_reply"])

    def test_empty_page(self):
        self.assertEqual(list_written_interpellation_pdfs(""), [])

    def test_non_str_input(self):
        with self.assertRaises(ValueError):
            list_written_interpellation_pdfs(None)


if __name__ == "__main__":
    unittest.main()
