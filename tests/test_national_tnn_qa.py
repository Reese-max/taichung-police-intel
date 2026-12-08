"""Tests for the Tainan council proceedings Q&A text parser."""
import unittest

from national.tnn_qa import parse_exchanges

TEXT = "\n".join(
    [
        "李議員宗翰：",
        "請問警察局，詐騙案件今年增加多少？",
        "主席：",
        "請警察局答復。",
        "警察局方局長仰寧：",
        "今年 1 到 6 月受理 1,200 件，會加強宣導。",
        "黃市長偉哲：市府會全力支持。",
        "王議員小明：派出所警力不足怎麼辦？",
        "警察局第一分局李分局長大明: 本分局會調整勤務。",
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
        "answer_excerpt": "今年 1 到 6 月受理 1,200 件，會加強宣導。",
    },
    {
        "councilor": "王小明",
        "question_excerpt": "派出所警力不足怎麼辦？",
        "answerer": "警察局第一分局李分局長大明",
        "answer_excerpt": "本分局會調整勤務。",
    },
]


class ParseExchangesTests(unittest.TestCase):
    def test_pairs_councilor_questions_with_police_answers(self):
        self.assertEqual(parse_exchanges(TEXT), EXPECTED)

    def test_long_excerpts_are_clipped_to_120_chars(self):
        text = "張議員三：" + "甲" * 200 + "\n警察局方局長仰寧：" + "乙" * 200
        result = parse_exchanges(text)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["question_excerpt"], "甲" * 119 + "…")
        self.assertEqual(result[0]["answer_excerpt"], "乙" * 119 + "…")
        self.assertLessEqual(len(result[0]["question_excerpt"]), 120)
        self.assertLessEqual(len(result[0]["answer_excerpt"]), 120)

    def test_blank_police_segment_is_ignored_and_pending_kept(self):
        text = "張議員三：問題\n警察局方局長仰寧：\n警察局方局長仰寧：答復"
        result = parse_exchanges(text)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["answer_excerpt"], "答復")

    def test_empty_and_unanswered_return_empty(self):
        self.assertEqual(parse_exchanges(""), [])
        self.assertEqual(parse_exchanges("警察局方局長仰寧：沒有人問。"), [])

    def test_non_text_raises(self):
        with self.assertRaises(ValueError):
            parse_exchanges(None)


if __name__ == "__main__":
    unittest.main()
