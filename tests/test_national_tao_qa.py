"""Tests for the Taoyuan police work-report Q&A text parser."""
import unittest

from national.tao_qa import EXCERPT_LIMIT, excerpt, parse_exchanges, report_date


TEXT = (
    "(二十)警察局（115 年 9 月 3 日）\n"
    "陳議員雅倫問：請說明詐騙案件統計。\n"
    "廖警察局長答：今年詐騙案件較去年下降。\n"
    "再問：請提供各分局數據。\n"
    "廖警察局長答：會後提供書面資料。\n"
    "李議員家豪問：路口監視器何時修復？\n"
    "請局長回答：這句不是標記\n"
    "黃議員婉如問：酒駕取締？\n"
    "交通警察大隊長答：持續加強。"
)


class ReportDateTests(unittest.TestCase):
    def test_full_width_parentheses(self):
        self.assertEqual(report_date("(二十)警察局（115 年 9 月 3 日）"), "2026-09-03")

    def test_half_width_parentheses(self):
        self.assertEqual(report_date("(1)警察局(114年12月1日)"), "2025-12-01")

    def test_no_date(self):
        self.assertIsNone(report_date("沒有日期"))

    def test_invalid_date(self):
        self.assertIsNone(report_date("（115年2月30日）"))


class ParseExchangesTests(unittest.TestCase):
    def test_three_exchanges(self):
        self.assertEqual(
            parse_exchanges(TEXT),
            [
                {
                    "councilor": "陳雅倫",
                    "question_excerpt": "請說明詐騙案件統計。",
                    "answerer": "廖警察局長",
                    "answer_excerpt": "今年詐騙案件較去年下降。",
                },
                {
                    "councilor": "陳雅倫",
                    "question_excerpt": "請提供各分局數據。",
                    "answerer": "廖警察局長",
                    "answer_excerpt": "會後提供書面資料。",
                },
                {
                    "councilor": "黃婉如",
                    "question_excerpt": "酒駕取締？",
                    "answerer": "交通警察大隊長",
                    "answer_excerpt": "持續加強。",
                },
            ],
        )

    def test_followup_without_question(self):
        self.assertEqual(parse_exchanges("再問：x\n廖警察局長答：y"), [])

    def test_mid_sentence_marker_ignored(self):
        self.assertEqual(parse_exchanges("他說陳議員雅倫問：x\n廖警察局長答：y"), [])

    def test_long_answer_excerpt(self):
        answer = "答" * 300
        result = parse_exchanges("陳議員雅倫問：q\n廖警察局長答：" + answer)
        self.assertEqual(len(result), 1)
        self.assertEqual(len(result[0]["answer_excerpt"]), EXCERPT_LIMIT)
        self.assertTrue(result[0]["answer_excerpt"].endswith("…"))

    def test_non_text_raises(self):
        with self.assertRaises(ValueError):
            parse_exchanges(None)


if __name__ == "__main__":
    unittest.main()
