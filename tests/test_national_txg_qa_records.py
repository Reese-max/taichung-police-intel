"""Tests for turning Taichung councilor/police exchanges into loader records."""
import json
import unittest
from pathlib import Path

from national.loader import normalize
from national.txg_qa import exchange_records, pair_police_exchanges

ROOT = Path(__file__).resolve().parents[1]


def txg_source():
    registry = json.loads(
        (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8")
    )
    return next(
        s for s in registry["sources"] if s["national_source_id"] == "N-COUNCIL-TXG"
    )


MEETING = {
    "proceedings_id": "0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f",
    "date": "2026-05-20",
    "session_display": "第4屆第7次定期會",
    "meeting_type": "業務質詢",
}

EXCHANGE = {
    "councilor": "王明哲",
    "question_ordinal": 3,
    "question_excerpt": "監視器何時補齊？",
    "answerer": "警察局吳局長敬田",
    "answer_ordinal": 4,
    "answer_excerpt": "本局將於年底前完成，會後提供書面資料。",
}


class ExchangeRecordsTests(unittest.TestCase):
    def test_single_exchange_becomes_one_record(self):
        self.assertEqual(
            exchange_records(MEETING, [EXCHANGE]),
            [
                {
                    "kind": "council_qa",
                    "external_id": "txg-qa:0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f:3",
                    "title": "王明哲議員問警察局：監視器何時補齊？",
                    "case_number": "第4屆第7次定期會 業務質詢",
                    "event_date": "2026-05-20",
                    "proposer": "王明哲",
                    "authority": "警察局吳局長敬田",
                    "outcome": "本局將於年底前完成，會後提供書面資料。",
                    "official_url": "https://yishi.tccc.gov.tw/meeting-records/"
                    "0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f",
                }
            ],
        )

    def test_record_passes_loader_normalize(self):
        record = exchange_records(MEETING, [EXCHANGE])[0]
        normalized = normalize(txg_source(), record)
        self.assertEqual(normalized["jurisdiction"], "臺中市")
        self.assertEqual(normalized["source_id"], "N-COUNCIL-TXG")
        self.assertEqual(normalized["rights_class"], "METADATA_ONLY")

    def test_long_excerpts_are_truncated(self):
        long = dict(
            EXCHANGE, question_excerpt="問" * 300, answer_excerpt="答" * 300
        )
        record = exchange_records(MEETING, [long])[0]
        self.assertEqual(len(record["outcome"]), 120)
        self.assertTrue(record["outcome"].endswith("…"))
        self.assertEqual(
            len(record["title"]), len("王明哲議員問警察局：") + 120
        )

    def test_blank_labels_and_answerer_defaults(self):
        meeting = dict(MEETING, session_display="   ", meeting_type=None)
        exchange = dict(EXCHANGE, answerer="   ")
        record = exchange_records(meeting, [exchange])[0]
        self.assertIsNone(record["case_number"])
        self.assertEqual(record["authority"], "警察局")

    def test_duplicate_ordinal_keeps_first_and_blank_answer_skipped(self):
        duplicate = dict(EXCHANGE, question_excerpt="另一個問題")
        blank = dict(EXCHANGE, question_ordinal=9, answer_excerpt="   ")
        records = exchange_records(MEETING, [EXCHANGE, duplicate, blank])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["title"], "王明哲議員問警察局：監視器何時補齊？")

    def test_errors(self):
        with self.assertRaises(ValueError):
            exchange_records("abc", [EXCHANGE])
        with self.assertRaises(ValueError):
            exchange_records(dict(MEETING, proceedings_id="abc"), [EXCHANGE])
        with self.assertRaises(ValueError):
            exchange_records(dict(MEETING, date="2026/05/20"), [EXCHANGE])
        with self.assertRaises(ValueError):
            exchange_records(MEETING, "abc")
        with self.assertRaises(ValueError):
            exchange_records(MEETING, [1])
        with self.assertRaises(ValueError):
            exchange_records(MEETING, [dict(EXCHANGE, question_ordinal=True)])

    def test_empty_input(self):
        self.assertEqual(exchange_records(MEETING, []), [])

    def test_end_to_end_from_pair_police_exchanges(self):
        paragraphs = [
            {"ordinal": 1, "speaker": "王議員明哲",
             "content": "請問警察局，監視器到底何時才能補齊？"},
            {"ordinal": 2, "speaker": "警察局吳局長敬田",
             "content": "本局將於今年年底前全數完成並提供書面資料。"},
        ]
        records = exchange_records(MEETING, pair_police_exchanges(paragraphs))
        self.assertEqual(len(records), 1)
        self.assertTrue(records[0]["external_id"].endswith(":1"))
        self.assertEqual(records[0]["outcome"], "本局將於今年年底前全數完成並提供書面資料。")


if __name__ == "__main__":
    unittest.main()
