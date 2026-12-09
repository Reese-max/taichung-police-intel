"""Tests for the Tainan council proceedings Q&A text parser."""
import unittest

from national.qa_shared import excerpt_clean
from national.tnn_qa import parse_exchanges

TEXT = "\n".join(
    [
        "李議員宗翰：",
        "請問警察局，詐騙案件今年增加多少？",
        "主席：",
        "請警察局答復。",
        "警察局方局長仰寧：",
        "今年 1 到 6 月受理 1,200 件，較去年同期增加一成，會加強宣導。",
        "黃市長偉哲：市府會全力支持。",
        "王議員小明：派出所警力不足怎麼辦？",
        "警察局第一分局李分局長大明: 本分局將調整勤務並新增警力配置。",
        "陳議員美華：",
        "只問市長。",
        "黃市長偉哲：",
        "好的。",
    ]
)

EXPECTED = [
    {
        "councilor": "李宗翰",
        "question_excerpt": "請問警察局，詐騙案件今年增加多少？",
        "answerer": "警察局方局長仰寧",
        "answer_excerpt": "今年 1 到 6 月受理 1,200 件，較去年同期增加一成，會加強宣導。",
        "turn_index": 0,
    },
    {
        "councilor": "王小明",
        "question_excerpt": "派出所警力不足怎麼辦？",
        "answerer": "警察局第一分局李分局長大明",
        "answer_excerpt": "本分局將調整勤務並新增警力配置。",
        "turn_index": 4,
    },
]

LONG_ANSWER = "今年南屯區受理詐騙案件1,234件，較去年同期下降約54%，本局持續加強宣導。"


class ParseExchangesTests(unittest.TestCase):
    def test_pairs_councilor_questions_with_police_answers(self):
        self.assertEqual(parse_exchanges(TEXT), EXPECTED)

    def test_same_councilor_turns_merge_and_thin_answers_skipped(self):
        text = (
            "李議員宗翰：請問小檜 溪周邊監視器設置進度？\n"
            "警察局方局長仰寧：是。\n"
            "李議員宗翰：請提供具體數據。\n"
            "警察局方局長仰寧：" + LONG_ANSWER + "\n"
            "李議員宗翰：還有嗎？\n"
            "警察局方局長仰寧：對。\n"
            "王議員小明：派出所警力不足怎麼辦？\n"
            "警察局方局長仰寧：好。"
        )
        self.assertEqual(
            parse_exchanges(text),
            [
                {
                    "councilor": "李宗翰",
                    "question_excerpt": "請問小檜溪周邊監視器設置進度？",
                    "answerer": "警察局方局長仰寧",
                    "answer_excerpt": LONG_ANSWER,
                    "turn_index": 0,
                },
            ],
        )

    def test_cjk_layout_spaces_removed_but_latin_spaces_kept(self):
        self.assertEqual(excerpt_clean("小檜 溪"), "小檜溪")
        self.assertEqual(excerpt_clean("數 據哪裡來 ？"), "數據哪裡來？")
        self.assertEqual(excerpt_clean("A 1 段"), "A 1 段")

    def test_long_excerpts_are_clipped_to_120_chars(self):
        text = "張議員三：" + "甲" * 200 + "\n警察局方局長仰寧：" + "乙" * 200
        result = parse_exchanges(text)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["question_excerpt"], "甲" * 119 + "…")
        self.assertEqual(result[0]["answer_excerpt"], "乙" * 119 + "…")
        self.assertLessEqual(len(result[0]["question_excerpt"]), 120)
        self.assertLessEqual(len(result[0]["answer_excerpt"]), 120)

    def test_blank_police_segment_is_ignored_and_pending_kept(self):
        text = (
            "張議員三：問題\n警察局方局長仰寧：\n"
            "警察局方局長仰寧：答復，將於會後提供完整書面資料供參考。"
        )
        result = parse_exchanges(text)
        self.assertEqual(len(result), 1)
        self.assertEqual(
            result[0]["answer_excerpt"], "答復，將於會後提供完整書面資料供參考。")

    def test_empty_and_unanswered_return_empty(self):
        self.assertEqual(parse_exchanges(""), [])
        self.assertEqual(parse_exchanges("警察局方局長仰寧：沒有人問。"), [])

    def test_non_text_raises(self):
        with self.assertRaises(ValueError):
            parse_exchanges(None)


if __name__ == "__main__":
    unittest.main()
