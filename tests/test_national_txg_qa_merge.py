"""One councilor's consecutive QA turns merge into a single council_qa record."""
import unittest

from national.txg_qa import exchange_records, pair_police_exchanges

MEETING = {
    "proceedings_id": "0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f",
    "date": "2026-08-31",
    "session_display": "第4屆第9次定期會",
    "meeting_type": "業務質詢",
}

LONG_ANSWER = "南屯區今年1月到7月640件，去年同期1,390件，下降約54%，本局持續加強宣導。"


def para(ordinal, speaker, content):
    return {"ordinal": ordinal, "speaker": speaker, "content": content}


class MergedExchangeTests(unittest.TestCase):
    def test_same_councilor_turns_merge_and_empty_answers_skipped(self):
        paragraphs = [
            para(0, "何議員文海", "請問警察局南屯區詐騙案件數量為何？"),
            para(1, "警察局局長", "是，感謝議員。"),
            para(2, "何議員文海", "請提供南屯區與全市具體統計數字與趨勢說明。"),
            para(3, "警察局局長", LONG_ANSWER),
            para(4, "何議員文海", "請問警察局還有沒有其他的防制作為可補充？"),
            para(5, "警察局局長", "對。"),
            para(6, "王議員建民", "請問警察局今年交通違規取締件數與情形為何？"),
            para(7, "警察局局長", "好。"),
        ]
        exchanges = pair_police_exchanges(paragraphs)
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(
            exchanges[0],
            {
                "councilor": "何文海",
                "question_ordinal": 0,
                "question_excerpt": "請問警察局南屯區詐騙案件數量為何？",
                "answerer": "警察局局長",
                "answer_ordinal": 3,
                "answer_excerpt": LONG_ANSWER,
            },
        )
        records = exchange_records(MEETING, exchanges)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["external_id"],
                         "txg-qa:0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f:0")
        self.assertEqual(records[0]["title"],
                         "何文海議員問警察局：請問警察局南屯區詐騙案件數量為何？")
        self.assertEqual(records[0]["outcome"], LONG_ANSWER)
        self.assertEqual(records[0]["authority"], "警察局局長")

    def test_first_substantive_question_turn_is_used(self):
        paragraphs = [
            para(0, "何議員文海", "好。"),
            para(1, "警察局局長", "是，感謝議員。"),
            para(2, "何議員文海", "請問警察局南屯區詐騙案件數量為何？"),
            para(3, "警察局局長", LONG_ANSWER),
        ]
        (exchange,) = pair_police_exchanges(paragraphs)
        self.assertEqual(exchange["question_ordinal"], 0)
        self.assertEqual(exchange["question_excerpt"],
                         "請問警察局南屯區詐騙案件數量為何？")

    def test_longest_substantive_answer_wins(self):
        shorter = "南屯區今年1月到7月640件，去年同期1,390件。"
        paragraphs = [
            para(0, "何議員文海", "請問警察局南屯區詐騙案件數量為何？"),
            para(1, "警察局局長", shorter),
            para(2, "何議員文海", "請警察局再具體說明趨勢變化與原因。"),
            para(3, "警察局局長", LONG_ANSWER + "謝謝。"),
        ]
        (exchange,) = pair_police_exchanges(paragraphs)
        self.assertEqual(exchange["answer_excerpt"], LONG_ANSWER + "謝謝。")
        self.assertEqual(exchange["answer_ordinal"], 3)

    def test_underscore_is_punctuation_and_does_not_count(self):
        thin = "南屯區今年1月到7月640件_"  # 14 real chars + "_" (connector punctuation)
        paragraphs = [
            para(0, "何議員文海", "請問警察局南屯區詐騙案件數量為何？"),
            para(1, "警察局局長", thin),
        ]
        self.assertEqual(pair_police_exchanges(paragraphs), [])

    def test_exactly_15_chars_is_substantive(self):
        answer = "南屯區今年1月到7月640件增"  # exactly 15 chars
        paragraphs = [
            para(0, "何議員文海", "請問警察局南屯區詐騙案件數量為何？"),
            para(1, "警察局局長", answer),
        ]
        (exchange,) = pair_police_exchanges(paragraphs)
        self.assertEqual(exchange["answer_excerpt"], answer)

    def test_symbols_count_toward_substantive(self):
        answer = "★" * 15  # symbols are not punctuation -> they count
        paragraphs = [
            para(0, "何議員文海", "請問警察局南屯區詐騙案件數量為何？"),
            para(1, "警察局局長", answer),
        ]
        (exchange,) = pair_police_exchanges(paragraphs)
        self.assertEqual(exchange["answer_excerpt"], answer)


if __name__ == "__main__":
    unittest.main()
