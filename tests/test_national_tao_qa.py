"""Tests for the Taoyuan police work-report Q&A text parser."""
import unittest

from national.qa_shared import excerpt_clean
from national.tao_qa import EXCERPT_LIMIT, parse_exchanges, report_date


TEXT = (
    "(二十)警察局（115 年 9 月 3 日）\n"
    "陳議員雅倫問：請說明詐騙案件統計。\n"
    "廖警察局長答：今年詐騙案件較去年同期下降約兩成。\n"
    "再問：請提供各分局數據。\n"
    "廖警察局長答：會後提供各分局完整書面資料與統計數據供參考。\n"
    "李議員家豪問：路口監視器何時修復？\n"
    "請局長回答：這句不是標記\n"
    "黃議員婉如問：酒駕取締？\n"
    "交通警察大隊長答：持續加強。"
)

LONG_ANSWER = "今年小檜溪與藝文一街、藝文二街共新增監視器128支，覆蓋率提升至92%。"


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
    def test_same_councilor_turns_merge_into_one_exchange(self):
        self.assertEqual(
            parse_exchanges(TEXT),
            [
                {
                    "councilor": "陳雅倫",
                    "question_excerpt": "請說明詐騙案件統計。",
                    "answerer": "廖警察局長",
                    "answer_excerpt": "會後提供各分局完整書面資料與統計數據供參考。",
                    "turn_index": 0,
                },
            ],
        )

    def test_thin_answers_drop_whole_run(self):
        # 陳雅倫's three turns answered 是。/60-char/對。 merge into one record
        # with the substantive answer; 李家豪's run answered 好。 yields nothing.
        text = (
            "陳議員雅倫問：請問警察局小檜 溪周邊監視器設置進度？\n"
            "廖警察局長答：是。\n"
            "再問：請提供具體數據。\n"
            "廖警察局長答：" + LONG_ANSWER + "\n"
            "再問：還有補充嗎？\n"
            "廖警察局長答：對。\n"
            "李議員家豪問：路口監視器何時修復？\n"
            "交通警察大隊長答：好。"
        )
        self.assertEqual(
            parse_exchanges(text),
            [
                {
                    "councilor": "陳雅倫",
                    "question_excerpt": "請問警察局小檜溪周邊監視器設置進度？",
                    "answerer": "廖警察局長",
                    "answer_excerpt": LONG_ANSWER,
                    "turn_index": 0,
                },
            ],
        )

    def test_cjk_layout_spaces_removed_but_latin_spaces_kept(self):
        self.assertEqual(excerpt_clean("小檜 溪"), "小檜溪")
        self.assertEqual(excerpt_clean("數 據哪裡來 ？"), "數據哪裡來？")
        self.assertEqual(excerpt_clean("A 1 段"), "A 1 段")
        self.assertEqual(excerpt_clean("唾液\n快篩"), "唾液快篩")
        self.assertEqual(excerpt_clean("唾液  快篩"), "唾液快篩")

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
