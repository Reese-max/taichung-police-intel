import copy
import unittest

from national.answer_timeline import answer_timeline

FIXTURE = [
    {"date": "2026-08-31", "councilor": "吳佩芸", "answerer": "警察局局長",
     "question_excerpt": "詐騙案件增加多少？",
     "answer_excerpt": "本局已成立打詐專責小組",
     "official_url": "https://example.test/a"},
    {"date": "2025-03-02", "councilor": "王大明", "answerer": "警察局局長",
     "question_excerpt": "車手問題",
     "answer_excerpt": "詐 騙 車手查緝持續加強",
     "official_url": "https://example.test/b"},
    {"date": None, "councilor": "李小華",
     "question_excerpt": "詐騙宣導",
     "answer_excerpt": "會後提供資料",
     "official_url": None},
    {"date": "2024-01-01", "councilor": "陳一",
     "question_excerpt": "公園路燈",
     "answer_excerpt": "轉請工務局",
     "official_url": "https://example.test/d"},
]


class AnswerTimelineTests(unittest.TestCase):
    def test_oldest_first_undated_last(self):
        results = answer_timeline(FIXTURE, "詐騙")
        self.assertEqual([r["councilor"] for r in results],
                         ["王大明", "吳佩芸", "李小華"])

    def test_result_fields(self):
        results = answer_timeline(FIXTURE, "詐騙")
        self.assertEqual(
            results[0],
            {"date": "2025-03-02", "councilor": "王大明",
             "answerer": "警察局局長",
             "question_excerpt": "車手問題",
             "answer_excerpt": "詐 騙 車手查緝持續加強",
             "official_url": "https://example.test/b"},
        )
        self.assertIsNone(results[2]["answerer"])
        self.assertIsNone(results[2]["date"])

    def test_keyword_with_whitespace(self):
        results = answer_timeline(FIXTURE, "詐 騙")
        self.assertEqual([r["councilor"] for r in results],
                         ["王大明", "吳佩芸", "李小華"])

    def test_no_match(self):
        self.assertEqual(answer_timeline(FIXTURE, "颱風"), [])

    def test_answer_excerpt_capped(self):
        exchange = {"date": "2026-01-01", "councilor": "王大明",
                    "question_excerpt": "治安", "answer_excerpt": "警" * 200}
        results = answer_timeline([exchange], "警")
        self.assertEqual(len(results[0]["answer_excerpt"]), 120)
        self.assertTrue(results[0]["answer_excerpt"].endswith("…"))

    def test_same_date_keeps_input_order(self):
        exchanges = [
            {"councilor": "甲", "question_excerpt": "詐騙一",
             "answer_excerpt": "答一", "date": "2026-01-01"},
            {"councilor": "乙", "question_excerpt": "詐騙二",
             "answer_excerpt": "答二", "date": "2026-01-01"},
        ]
        results = answer_timeline(exchanges, "詐騙")
        self.assertEqual([r["councilor"] for r in results], ["甲", "乙"])

    def test_invalid_input(self):
        with self.assertRaises(ValueError):
            answer_timeline(FIXTURE, "")
        with self.assertRaises(ValueError):
            answer_timeline(FIXTURE, "  ")
        with self.assertRaises(ValueError):
            answer_timeline(FIXTURE, None)
        with self.assertRaises(ValueError):
            answer_timeline(None, "詐騙")
        with self.assertRaises(ValueError):
            answer_timeline(["not a dict"], "詐騙")
        with self.assertRaises(ValueError):
            answer_timeline(
                [{"councilor": "甲", "question_excerpt": "詐騙",
                  "answer_excerpt": None}], "詐騙")
        with self.assertRaises(ValueError):
            answer_timeline(
                [{"councilor": "甲", "question_excerpt": "詐騙",
                  "answer_excerpt": "答", "date": 20260101}], "詐騙")

    def test_input_not_mutated(self):
        fixture = copy.deepcopy(FIXTURE)
        snapshot = copy.deepcopy(fixture)
        answer_timeline(fixture, "詐騙")
        self.assertEqual(fixture, snapshot)


if __name__ == "__main__":
    unittest.main()
