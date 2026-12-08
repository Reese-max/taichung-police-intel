"""Tests for parsing Taipei gaz.tcc.gov.tw doc_viewer detail pages."""
import unittest

from national.tcc_dq import GAZ_BASE, parse_dq_viewer


class ParseDqViewerTests(unittest.TestCase):
    def test_extracts_pdf_reply_and_aq_number(self):
        page = (
            '<a href="/pdf/viewer.html?id=8a1f3c9e">AQ123456.pdf</a>'
            '<a href="javascript:void(0)" onclick="doReply(\'4521\')">'
            "市府答覆文</a>"
        )
        self.assertEqual(
            parse_dq_viewer(page),
            {
                "question_pdf_url": GAZ_BASE
                + "/pdf/viewer.html?id=8a1f3c9e",
                "reply_url": GAZ_BASE + "/pdf/docReply.html?rid=4521",
                "aq_number": "AQ123456",
            },
        )

    def test_absolute_pdf_link(self):
        page = (
            '<a href="https://gaz.tcc.gov.tw/pdf/viewer.html'
            '?id=ABC123&amp;x=1">質詢本文</a>'
        )
        result = parse_dq_viewer(page)
        self.assertEqual(
            result["question_pdf_url"],
            GAZ_BASE + "/pdf/viewer.html?id=ABC123",
        )

    def test_reply_url_link_without_doreply(self):
        page = '<a href="/pdf/docReply.html?rid=77">市府答覆文</a>'
        self.assertEqual(
            parse_dq_viewer(page)["reply_url"],
            GAZ_BASE + "/pdf/docReply.html?rid=77",
        )

    def test_first_doreply_wins(self):
        page = 'doReply("11") doReply("22")'
        self.assertEqual(
            parse_dq_viewer(page)["reply_url"],
            GAZ_BASE + "/pdf/docReply.html?rid=11",
        )

    def test_empty_doreply_argument(self):
        self.assertIsNone(parse_dq_viewer("doReply('')")["reply_url"])

    def test_shell_page_returns_all_none(self):
        result = parse_dq_viewer("<html><body>請重新整理</body></html>")
        self.assertEqual(
            result,
            {"question_pdf_url": None, "reply_url": None, "aq_number": None},
        )

    def test_non_str_raises(self):
        with self.assertRaises(ValueError):
            parse_dq_viewer(None)
        with self.assertRaises(ValueError):
            parse_dq_viewer(b"x")


if __name__ == "__main__":
    unittest.main()
