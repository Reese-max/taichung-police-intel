import unittest

from national.forecast import rank_question_topics

TERMS = ["詐騙", "毒品", "派出所", "警力", "酒駕"]

EXCHANGES = [
    {"date": "2026-08-31", "councilor": "吳佩芸",
     "question_excerpt": "請問局長詐騙案件 今年增加多少？",
     "official_url": "https://example.test/a"},
    {"date": "2026-05-10", "councilor": "王大明",
     "question_excerpt": "詐騙車手與毒品問題",
     "official_url": "https://example.test/b"},
    {"date": None, "councilor": "李小華",
     "question_excerpt": "派出所警力不足",
     "official_url": None},
    {"date": "2026-09-01", "councilor": "王大明",
     "question_excerpt": "毒 品防制",
     "official_url": "https://example.test/c"},
    {"date": "2026-01-01", "councilor": "陳一",
     "question_excerpt": "公園路燈",
     "official_url": "https://example.test/d"},
]


class ForecastTests(unittest.TestCase):
    def test_topic_order(self):
        results = rank_question_topics(EXCHANGES, TERMS)
        self.assertEqual([r["topic"] for r in results],
                         ["毒品", "詐騙", "派出所", "警力"])

    def test_drug_entry(self):
        entry = rank_question_topics(EXCHANGES, TERMS)[0]
        self.assertEqual(entry["topic"], "毒品")
        self.assertEqual(entry["exchanges"], 2)
        self.assertEqual(entry["councilors"], ["王大明"])
        self.assertEqual(entry["latest_date"], "2026-09-01")

    def test_fraud_entry(self):
        entry = rank_question_topics(EXCHANGES, TERMS)[1]
        self.assertEqual(entry["topic"], "詐騙")
        self.assertEqual(entry["exchanges"], 2)
        self.assertEqual(entry["councilors"], ["吳佩芸", "王大明"])
        self.assertEqual(entry["latest_date"], "2026-08-31")
        self.assertEqual([s["date"] for s in entry["sources"]],
                         ["2026-08-31", "2026-05-10"])
        self.assertEqual(
            entry["sources"][0],
            {"date": "2026-08-31", "councilor": "吳佩芸",
             "official_url": "https://example.test/a",
             "question_excerpt": "請問局長詐騙案件 今年增加多少？"},
        )

    def test_undated_topic_latest_date_is_none(self):
        entry = rank_question_topics(EXCHANGES, TERMS)[2]
        self.assertEqual(entry["topic"], "派出所")
        self.assertIsNone(entry["latest_date"])

    def test_result_keys(self):
        for entry in rank_question_topics(EXCHANGES, TERMS):
            self.assertEqual(set(entry),
                             {"topic", "exchanges", "councilors",
                              "latest_date", "sources"})

    def test_max_sources(self):
        entry = rank_question_topics(EXCHANGES, TERMS, max_sources=1)[0]
        self.assertEqual(entry["topic"], "毒品")
        self.assertEqual(len(entry["sources"]), 1)
        self.assertEqual(entry["sources"][0]["official_url"],
                         "https://example.test/c")

    def test_default_terms(self):
        results = rank_question_topics(
            [{"councilor": "王大明", "question_excerpt": "酒駕取締",
              "date": "2026-01-02", "official_url": None}])
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["topic"], "酒駕")

    def test_empty_exchanges(self):
        self.assertEqual(rank_question_topics([], TERMS), [])

    def test_invalid_input(self):
        with self.assertRaises(ValueError):
            rank_question_topics(["not a dict"], TERMS)
        with self.assertRaises(ValueError):
            rank_question_topics([{"councilor": "王大明"}], TERMS)
        with self.assertRaises(ValueError):
            rank_question_topics(EXCHANGES, [""])
        with self.assertRaises(ValueError):
            rank_question_topics(EXCHANGES, TERMS, max_sources=0)
        with self.assertRaises(ValueError):
            rank_question_topics(EXCHANGES, TERMS, max_sources=True)


if __name__ == "__main__":
    unittest.main()
