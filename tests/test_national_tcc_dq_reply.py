"""Tests for parsing Taipei gaz.tcc.gov.tw docReply answer pages."""
import unittest

from national.tcc_dq import parse_dq_reply


class ParseDqReplyTests(unittest.TestCase):
    def test_extracts_date_doc_number_and_excerpt(self):
        page = (
            '<section class="cp">'
            '<div id="htitle">臺北市政府 函 '
            "民國115年06月02日府授警行字第 1153012345 號函答覆</div>"
            '<div class="cptable"><table>'
            "<tr><td>主旨：有關分局搜索案，復如說明。</td></tr>"
            "<tr><td>說明：一、已依法辦理。</td></tr>"
            "</table></div></section>"
        )
        self.assertEqual(
            parse_dq_reply(page),
            {
                "reply_date": "2026-06-02",
                "doc_number": "府授警行字第1153012345號",
                "is_police": True,
                "excerpt": "有關分局搜索案，復如說明。 一、已依法辦理。",
            },
        )

    def test_non_police_doc_number(self):
        page = (
            '<section class="cp">'
            '<div id="htitle">臺北市政府 函 '
            "民國115年6月2日府授衛健字第1153000001號函答覆</div>"
            '<div class="cptable">主旨：復如說明。</div>'
            "</section>"
        )
        result = parse_dq_reply(page)
        self.assertEqual(result["reply_date"], "2026-06-02")
        self.assertEqual(result["doc_number"], "府授衛健字第1153000001號")
        self.assertFalse(result["is_police"])

    def test_excerpt_truncated_at_120_chars(self):
        page = (
            '<section class="cp"><div class="cptable">主旨：'
            + "字" * 300
            + "</div></section>"
        )
        excerpt = parse_dq_reply(page)["excerpt"]
        self.assertEqual(excerpt, "字" * 120)
        self.assertEqual(len(excerpt), 120)

    def test_cptable_requires_section_cp_ancestor(self):
        page = '<div class="cp"><div class="cptable">主旨：內容。</div></div>'
        self.assertIsNone(parse_dq_reply(page)["excerpt"])
        nested = (
            '<section class="cp main"><div class="x cptable">'
            "主旨：內容。</div></section>"
        )
        self.assertEqual(parse_dq_reply(nested)["excerpt"], "內容。")

    def test_invalid_date_returns_none(self):
        page = (
            '<section class="cp"><div id="htitle">臺北市政府 函 '
            "民國115年13月40日府授衛健字第1153000001號函答覆</div>"
            '<div class="cptable">主旨：內容。</div></section>'
        )
        self.assertIsNone(parse_dq_reply(page)["reply_date"])

    def test_shell_page_returns_all_empty(self):
        result = parse_dq_reply("<html><body>請重新整理</body></html>")
        self.assertEqual(
            result,
            {
                "reply_date": None,
                "doc_number": None,
                "is_police": False,
                "excerpt": None,
            },
        )

    def test_non_str_raises(self):
        with self.assertRaises(ValueError):
            parse_dq_reply(None)
        with self.assertRaises(ValueError):
            parse_dq_reply(b"x")


if __name__ == "__main__":
    unittest.main()
