"""Tests for follow-up commitment filtering of Taoyuan police Q&A exchanges."""
import unittest

from national.tao_qa import EXCERPT_LIMIT, followup_exchanges, parse_exchanges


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


class FollowupExchangesTests(unittest.TestCase):
    def test_only_followup_answers_kept(self):
        self.assertEqual(
            followup_exchanges(TEXT),
            [
                {
                    "councilor": "陳雅倫",
                    "question_excerpt": "請提供各分局數據。",
                    "answerer": "廖警察局長",
                    "answer_excerpt": "會後提供書面資料。",
                    "followup_terms": ["會後提供", "書面資料"],
                }
            ],
        )

    def test_terms_computed_on_full_body(self):
        text = (
            "陳議員雅倫問：q\n廖警察局長答："
            + "甲" * 200
            + "本案將送市府研究辦理。"
        )
        result = followup_exchanges(text)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["followup_terms"], ["送市府研究", "研究辦理"])
        self.assertEqual(len(result[0]["answer_excerpt"]), EXCERPT_LIMIT)
        self.assertNotIn("研究", result[0]["answer_excerpt"])

    def test_whitespace_inside_phrase_matches(self):
        result = followup_exchanges("陳議員雅倫問：q\n廖警察局長答：會後\n提供")
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["followup_terms"], ["會後提供"])

    def test_no_followup_terms(self):
        self.assertEqual(
            followup_exchanges("陳議員雅倫問：q\n廖警察局長答：持續加強。"), []
        )

    def test_non_text_raises(self):
        with self.assertRaises(ValueError):
            followup_exchanges(None)

    def test_parse_exchanges_unchanged(self):
        result = parse_exchanges(TEXT)
        self.assertEqual(len(result), 3)
        for exchange in result:
            self.assertNotIn("followup_terms", exchange)


if __name__ == "__main__":
    unittest.main()
