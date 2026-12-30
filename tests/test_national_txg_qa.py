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
    para(1, "吳議員佩芸", "請說明詐騙案件今年與去年同期的統計變化。"),
    para(2, "吳議員佩芸", "並請提供各分局轄區件數。"),
    para(3, "警察局吳局長敬田", "是，感謝議員。"),
    para(4, "警察局刑事警察大隊林大隊長", "南屯區今年1月到7月640件，去年同期1,390件。"),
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

    def test_run_merges_into_one_exchange_and_thin_answer_skips(self):
        exchanges = pair_police_exchanges(SCENARIO)
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(
            exchanges[0],
            {
                "councilor": "吳佩芸",
                "question_ordinal": 1,
                "question_excerpt": "並請提供各分局轄區件數。",
                "answerer": "警察局刑事警察大隊林大隊長",
                "answer_ordinal": 4,
                "answer_excerpt": "南屯區今年1月到7月640件，去年同期1,390件。",
            },
        )

    def test_chair_handoff_pairs_the_police_reply(self):
        paragraphs = [
            para(0, "吳議員佩芸", "質詢：請問警察局今年攔阻詐騙件數？"),
            para(1, "主席(張議長清照)", "請答復"),
            para(2, "警察局吳局長敬田", "答復：今年迄今已攔阻詐騙1,234件。"),
        ]
        exchanges = pair_police_exchanges(paragraphs)
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(exchanges[0]["question_ordinal"], 0)
        self.assertEqual(exchanges[0]["answer_ordinal"], 2)

    def test_police_alone_yields_nothing(self):
        self.assertEqual(pair_police_exchanges([para(0, "警察局吳局長敬田", "報告")]), [])

    def test_different_councilor_in_a_row_yields_nothing(self):
        paragraphs = [
            para(0, "吳議員佩芸", "質詢一"),
            para(1, "陳議員淑華", "質詢二"),
            para(2, "警察局吳局長敬田", "答復：本局將於會後提供完整書面資料。"),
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
            para(0, "吳議員佩芸", "質詢：請問警察局今年攔阻詐騙件數？"),
            para(1, "主席(張議長清照)", "   "),
            para(2, "警察局吳局長敬田", "答復：今年迄今已攔阻詐騙1,234件。"),
        ]
        exchanges = pair_police_exchanges(paragraphs)
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(exchanges[0]["question_ordinal"], 0)
        self.assertEqual(exchanges[0]["answer_ordinal"], 2)

    def test_excerpt(self):
        self.assertEqual(excerpt("a  b\n c"), "a b c")
        paragraphs = [
            para(0, "吳議員佩芸", "政" * 200),
            para(1, "警察局吳局長敬田", "答" * 20),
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
