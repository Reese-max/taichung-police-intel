import unittest

from national.txg_qa import (
    councilor_name,
    excerpt,
    is_police,
    pair_police_exchanges,
)


def para(ordinal, speaker, content):
    return {"ordinal": ordinal, "speaker": speaker, "content": content}


SCENARIO = [
    para(0, "主席(張議長清照)", "開會"),
    para(1, "吳議員佩芸", "請說明詐騙"),
    para(2, "吳議員佩芸", "統計。"),
    para(3, "警察局吳局長敬田", "今年下降"),
    para(4, "警察局刑事警察大隊林大隊長", "補充"),
    para(5, "陳議員淑華", "監視器？"),
    para(6, "警察局吳局長敬田", "會後提供"),
]


class TxgQaTests(unittest.TestCase):
    def test_speaker_classification(self):
        self.assertEqual(councilor_name("吳議員佩芸"), "吳佩芸")
        self.assertIsNone(councilor_name("主席(張議長清照)"))
        self.assertIsNone(councilor_name("警察局吳局長敬田"))
        self.assertIsNone(councilor_name("議員"))
        self.assertTrue(is_police("警察局吳局長敬田"))
        self.assertFalse(is_police("吳議員佩芸"))

    def test_two_exchanges(self):
        exchanges = pair_police_exchanges(SCENARIO)
        self.assertEqual(len(exchanges), 2)
        self.assertEqual(
            exchanges[0],
            {
                "councilor": "吳佩芸",
                "question_ordinal": 1,
                "question_excerpt": "請說明詐騙統計。",
                "answerer": "警察局吳局長敬田",
                "answer_ordinal": 3,
                "answer_excerpt": "今年下降補充",
            },
        )
        self.assertEqual(exchanges[1]["councilor"], "陳淑華")
        self.assertEqual(exchanges[1]["question_ordinal"], 5)
        self.assertEqual(exchanges[1]["answer_ordinal"], 6)

    def test_chair_between_councilor_and_police_yields_nothing(self):
        paragraphs = [
            para(0, "吳議員佩芸", "質詢"),
            para(1, "主席(張議長清照)", "請答復"),
            para(2, "警察局吳局長敬田", "答復"),
        ]
        self.assertEqual(pair_police_exchanges(paragraphs), [])

    def test_police_alone_yields_nothing(self):
        self.assertEqual(pair_police_exchanges([para(0, "警察局吳局長敬田", "報告")]), [])

    def test_different_councilor_in_a_row_yields_nothing(self):
        paragraphs = [
            para(0, "吳議員佩芸", "質詢一"),
            para(1, "陳議員淑華", "質詢二"),
            para(2, "警察局吳局長敬田", "答復"),
        ]
        exchanges = pair_police_exchanges(paragraphs)
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(exchanges[0]["councilor"], "陳淑華")

    def test_order_independent(self):
        self.assertEqual(
            pair_police_exchanges(SCENARIO),
            pair_police_exchanges(list(reversed(SCENARIO))),
        )

    def test_blank_paragraph_does_not_break_pair(self):
        paragraphs = [
            para(0, "吳議員佩芸", "質詢"),
            para(1, "主席(張議長清照)", "   "),
            para(2, "警察局吳局長敬田", "答復"),
        ]
        exchanges = pair_police_exchanges(paragraphs)
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(exchanges[0]["question_ordinal"], 0)
        self.assertEqual(exchanges[0]["answer_ordinal"], 2)

    def test_excerpt(self):
        self.assertEqual(excerpt("a  b\n c"), "a b c")
        paragraphs = [
            para(0, "吳議員佩芸", "政" * 200),
            para(1, "警察局吳局長敬田", "答"),
        ]
        question_excerpt = pair_police_exchanges(paragraphs)[0]["question_excerpt"]
        self.assertEqual(len(question_excerpt), 120)
        self.assertTrue(question_excerpt.endswith("…"))

    def test_invalid_input(self):
        with self.assertRaises(ValueError):
            pair_police_exchanges([{"ordinal": "1", "speaker": "x", "content": "y"}])
        with self.assertRaises(ValueError):
            pair_police_exchanges([para(0, "x", "y"), "not a dict"])
        with self.assertRaises(ValueError):
            pair_police_exchanges([{"ordinal": True, "speaker": "x", "content": "y"}])


if __name__ == "__main__":
    unittest.main()
