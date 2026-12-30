"""Chair/mayor hand-offs between a councilor question and the police reply
are moved behind the reply so it pairs instead of dropping the exchange."""
import copy
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch

from national.adapters.txg_qa import TxgQaAdapter
from national.store import ROOT
from national.txg_qa import pair_police_exchanges, unanswered_questions

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PID = "0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f"

QUESTION = "請問警察局今年攔阻詐騙的件數是多少？"
ANSWER = "報告議員，今年迄今已攔阻詐騙1,234件，本局持續加強宣導。"


def para(ordinal, speaker, content):
    return {"ordinal": ordinal, "speaker": speaker, "content": content}


class ChairHandoffTests(unittest.TestCase):
    def test_chair_handoff_pairs_the_reply(self):
        paragraphs = [
            para(0, "吳議員佩芸", QUESTION),
            para(1, "主席(張議長清照)", "好，現在請警察局吳局長做簡要說明。"),
            para(2, "警察局吳局長敬田", ANSWER),
        ]
        exchanges = pair_police_exchanges(paragraphs)
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(exchanges[0]["councilor"], "吳佩芸")
        self.assertEqual(exchanges[0]["question_ordinal"], 0)
        self.assertEqual(exchanges[0]["answer_ordinal"], 2)
        self.assertIn("1,234件", exchanges[0]["answer_excerpt"])
        self.assertEqual(unanswered_questions(paragraphs), [])

    def test_mayor_handoff_pairs_the_reply(self):
        paragraphs = [
            para(0, "吳議員佩芸", QUESTION),
            para(1, "盧市長秀燕", "這個部分請警察局長說明。"),
            para(2, "警察局吳局長敬田", ANSWER),
        ]
        exchanges = pair_police_exchanges(paragraphs)
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(exchanges[0]["councilor"], "吳佩芸")
        self.assertEqual(exchanges[0]["question_ordinal"], 0)
        self.assertEqual(exchanges[0]["answer_ordinal"], 2)

    def test_two_handoffs_in_a_row_pair_the_reply(self):
        paragraphs = [
            para(0, "吳議員佩芸", QUESTION),
            para(1, "主席", "請市長答復"),
            para(2, "盧市長秀燕", "請警察局長說明。"),
            para(3, "警察局吳局長敬田", ANSWER),
        ]
        exchanges = pair_police_exchanges(paragraphs)
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(exchanges[0]["councilor"], "吳佩芸")
        self.assertEqual(exchanges[0]["question_ordinal"], 0)
        self.assertEqual(exchanges[0]["answer_ordinal"], 3)

    def test_non_handoff_middle_turns_still_yield_nothing(self):
        long_text = ("接下來這個部分請警察局長說明，並一併報告各分局今年以來"
                     "在路口安全與宣導方面的執行成效。")
        self.assertGreater(len("".join(long_text.split())), 40)
        cases = [
            para(1, "主席", "休息十分鐘。"),
            para(1, "主席", "請交通局葉局長說明。"),
            para(1, "主席", long_text),
            para(1, "交通局葉局長", "請參考本局資料說明。"),
        ]
        for middle in cases:
            with self.subTest(middle=middle["speaker"] + ":" + middle["content"]):
                paragraphs = [
                    para(0, "吳議員佩芸", QUESTION),
                    middle,
                    para(2, "警察局吳局長敬田", ANSWER),
                ]
                self.assertEqual(pair_police_exchanges(paragraphs), [])

    def test_later_question_stays_its_own_record(self):
        paragraphs = [
            para(0, "吳議員佩芸", QUESTION),
            para(1, "主席", "請答復"),
            para(2, "警察局吳局長敬田", ANSWER),
            para(3, "吳議員佩芸", "請問路口監視器今年增設數量與預算為何？"),
            para(4, "警察局吳局長敬田",
                 "報告議員，監視器今年增設二百支並持續規劃。"),
        ]
        exchanges = pair_police_exchanges(paragraphs)
        self.assertEqual(
            [item["question_ordinal"] for item in exchanges], [0, 3])
        self.assertEqual(
            [item["answer_ordinal"] for item in exchanges], [2, 4])


class ChairHandoffAdapterTests(unittest.TestCase):
    def _adapter(self, stored_outcomes):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        adapter = TxgQaAdapter(source, session=Mock(headers={}),
                               today=date(2026, 8, 10), lookback_days=30,
                               stored_outcomes=stored_outcomes)
        return source, adapter

    def _payload(self, rows):
        return {"success": True, "data": {
            "proceedingsId": PID,
            "meetingTypeName": "業務質詢",
            "sessionDisplay": "第4屆第9次定期會",
            "proceedingContents": [
                {"speaker": {"name": row["speaker"]}, "content": row["content"],
                 "isDeleted": False}
                for row in rows
            ],
        }}

    def test_stale_no_reply_row_is_retracted(self):
        rows = [
            para(0, "吳議員佩芸", "請問警察局今年監視器增設的進度為何？"),
            para(1, "主席", "休息十分鐘。"),
            para(2, "吳議員佩芸", QUESTION),
            para(3, "主席", "請答復"),
            para(4, "警察局吳局長敬田", ANSWER),
        ]
        stored = [
            ("txg-qa:" + PID + ":0", None),
            ("txg-qa:" + PID + ":9", "報告議員，本局已有完整答復。"),
            ("txg-qa:99999999-9999-9999-9999-999999999999:0", None),
        ]
        source, adapter = self._adapter(stored)
        with patch.object(adapter, "request",
                          return_value=self._payload(rows)) as request:
            records = adapter._meeting_records(PID, "2026-08-31")
        request.assert_called_once()
        self.assertEqual(
            [record["external_id"] for record in records],
            ["txg-qa:" + PID + ":2"])
        self.assertTrue(records[0]["outcome"])
        self.assertEqual(adapter.retracted_ids,
                         ["txg-qa:" + PID + ":0", "txg-qa:" + PID + ":9"])

    def test_empty_meeting_retracts_nothing(self):
        rows = [para(0, "主席", "開會")]
        stored = [("txg-qa:" + PID + ":0", None)]
        source, adapter = self._adapter(stored)
        with patch.object(adapter, "request",
                          return_value=self._payload(rows)) as request:
            records = adapter._meeting_records(PID, "2026-08-31")
        request.assert_called_once()
        self.assertEqual(records, [])
        self.assertEqual(adapter.retracted_ids, [])


if __name__ == "__main__":
    unittest.main()
