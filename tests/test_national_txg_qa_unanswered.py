"""Councilor questions to the police with no paired reply are kept with an empty answer."""
import copy
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch

from national.adapters.txg_qa import TxgQaAdapter
from national.loader import normalize
from national.store import ROOT
from national.txg_qa import (
    exchange_records, pair_police_exchanges, unanswered_questions)

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

MEETING = {
    "proceedings_id": "0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f",
    "date": "2026-08-31",
    "session_display": "第4屆第9次定期會",
    "meeting_type": "業務質詢",
}

FRAUD_ANSWER = "南屯區今年1月到7月640件，去年同期1,390件，本局持續加強宣導。"


def para(ordinal, speaker, content):
    return {"ordinal": ordinal, "speaker": speaker, "content": content}


def wang_pair(start=90):
    """A valid paired exchange by 王建民 so step 1 does not return early."""
    return [
        para(start, "王議員建民", "請問警察局今年交通事故的處理件數是多少？"),
        para(start + 1, "警察局局長",
             "報告議員，今年交通事故處理件數持續增加，本局加強宣導與執法。"),
    ]


def joint_paragraphs():
    return [
        para(0, "吳議員佩芸", "請問局長，南屯區各里的詐騙案件今年增加多少？"),
        para(1, "何議員文海", "請局長一併說明南屯區各里的詐騙案件統計數字。"),
        para(2, "警察局吳局長敬田", FRAUD_ANSWER),
    ]


class UnansweredQuestionTests(unittest.TestCase):
    def test_joint_questioning_keeps_first_councilor(self):
        paragraphs = joint_paragraphs()
        self.assertEqual(
            [item["councilor"] for item in pair_police_exchanges(paragraphs)],
            ["何文海"])
        items = unanswered_questions(paragraphs)
        self.assertEqual(len(items), 1)
        item = items[0]
        self.assertEqual(item["councilor"], "吳佩芸")
        self.assertEqual(item["question_ordinal"], 0)
        self.assertIn("詐騙", item["question_excerpt"])
        self.assertLessEqual(len(item["question_excerpt"]), 120)
        self.assertEqual(item["answerer"], "警察局")
        self.assertIsNone(item["answer_ordinal"])
        self.assertEqual(item["answer_excerpt"], "")
        self.assertIs(item["unanswered"], True)

    def test_joint_questioning_records(self):
        paragraphs = joint_paragraphs()
        exchanges = pair_police_exchanges(paragraphs) + unanswered_questions(paragraphs)
        records = exchange_records(MEETING, exchanges)
        self.assertEqual(len(records), 2)
        self.assertEqual(len({record["external_id"] for record in records}), 2)
        wu = next(record for record in records if record["proposer"] == "吳佩芸")
        self.assertIsNone(wu["outcome"])
        self.assertEqual(wu["authority"], "警察局")
        self.assertTrue(wu["title"].startswith("吳佩芸議員問警察局："))
        for record in records:
            normalize(SOURCES["N-COUNCIL-TXG"], record)

    def test_chair_between_question_and_reply(self):
        paragraphs = [
            para(0, "吳議員佩芸", "請問警察局今年攔阻詐騙的件數是多少？"),
            para(1, "主席", "請答復"),
            para(2, "警察局局長", "報告議員，今年攔阻詐騙件數統計如下，本局持續加強宣導。"),
        ] + wang_pair()
        self.assertIn(
            "吳佩芸",
            [item["councilor"] for item in pair_police_exchanges(paragraphs)])
        self.assertEqual(unanswered_questions(paragraphs), [])

    def test_thin_reply_only(self):
        paragraphs = [
            para(0, "吳議員佩芸", "請問警察局今年攔阻詐騙的件數是多少？"),
            para(1, "警察局局長", "好。"),
        ] + wang_pair()
        items = unanswered_questions(paragraphs)
        self.assertEqual([item["councilor"] for item in items], ["吳佩芸"])

    def test_other_agency_question_is_not_kept(self):
        paragraphs = [
            para(0, "吳議員佩芸", "請問交通局今年違停拖吊的件數是多少？"),
            para(1, "交通局葉局長",
                 "報告議員，今年違停拖吊件數統計如下，本局持續加強執法與宣導。"),
        ] + wang_pair()
        self.assertFalse(
            any(item["councilor"] == "吳佩芸" for item in unanswered_questions(paragraphs)))

    def test_thanks_without_a_question_is_not_kept(self):
        paragraphs = [
            para(0, "吳議員佩芸", "感謝警察局同仁這段時間在第一線的辛苦付出與協助。"),
        ] + wang_pair()
        self.assertFalse(
            any(item["councilor"] == "吳佩芸" for item in unanswered_questions(paragraphs)))

    def test_councilor_with_paired_exchange_gets_no_unanswered_item(self):
        paragraphs = [
            para(0, "何議員文海", "請問警察局詐騙案件數量為何？"),
            para(1, "警察局局長", FRAUD_ANSWER),
            para(2, "主席", "休息十分鐘"),
            para(3, "何議員文海", "請問警察局今年監視器增設的進度為何？"),
        ] + wang_pair()
        self.assertFalse(
            any(item["councilor"] == "何文海" for item in unanswered_questions(paragraphs)))

    def test_two_unanswered_runs_yield_one_item_from_the_first(self):
        paragraphs = [
            para(0, "吳議員佩芸", "請問警察局今年詐騙案件的數量為何？"),
            para(1, "主席", "休息十分鐘"),
            para(2, "吳議員佩芸", "請問警察局今年監視器增設的進度為何？"),
            para(3, "主席", "時間到"),
        ] + wang_pair()
        items = unanswered_questions(paragraphs)
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["councilor"], "吳佩芸")
        self.assertEqual(items[0]["question_ordinal"], 0)

    def test_no_paired_exchange_at_all_returns_empty(self):
        paragraphs = [
            para(0, "吳議員佩芸", "請問警察局今年詐騙案件的數量為何？"),
            para(1, "主席", "請答復"),
        ]
        self.assertEqual(pair_police_exchanges(paragraphs), [])
        self.assertEqual(unanswered_questions(paragraphs), [])

    def test_long_question_excerpt_contains_late_topic_term(self):
        question = ("本席關心警察局執法成效與市民安全。"
                    + "議員持續追問市區治安改善的具體作為，" * 18
                    + "詐騙案件的攔阻成效到底如何？")
        self.assertGreater(question.find("詐騙"), 300)
        paragraphs = [
            para(0, "吳議員佩芸", question),
            para(1, "主席", "請答復"),
        ] + wang_pair()
        items = unanswered_questions(paragraphs)
        self.assertEqual(len(items), 1)
        self.assertIn("詐騙", items[0]["question_excerpt"])
        self.assertLessEqual(len(items[0]["question_excerpt"]), 120)


class UnansweredExchangeRecordTests(unittest.TestCase):
    def test_blank_answer_without_flag_is_still_skipped(self):
        exchange = dict(pair_police_exchanges(joint_paragraphs())[0],
                        answer_excerpt="")
        self.assertEqual(exchange_records(MEETING, [exchange]), [])

    def test_non_bool_unanswered_raises(self):
        exchange = dict(pair_police_exchanges(joint_paragraphs())[0],
                        unanswered="yes")
        with self.assertRaises(ValueError):
            exchange_records(MEETING, [exchange])


class UnansweredAdapterTests(unittest.TestCase):
    def test_meeting_records_include_unanswered(self):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        adapter = TxgQaAdapter(source, session=Mock(headers={}),
                               today=date(2026, 8, 10), lookback_days=30)
        payload = {"success": True, "data": {
            "proceedingsId": MEETING["proceedings_id"],
            "meetingTypeName": "業務質詢",
            "sessionDisplay": "第4屆第9次定期會",
            "proceedingContents": [
                {"speaker": {"name": row["speaker"]}, "content": row["content"],
                 "isDeleted": False}
                for row in joint_paragraphs()
            ],
        }}
        with patch.object(adapter, "request", return_value=payload) as request:
            records = adapter._meeting_records(MEETING["proceedings_id"], "2026-08-31")
        request.assert_called_once()
        self.assertEqual(
            {record["proposer"] for record in records}, {"何文海", "吳佩芸"})
        wu = next(record for record in records if record["proposer"] == "吳佩芸")
        self.assertIsNone(wu["outcome"])
        for record in records:
            normalize(source, record)


if __name__ == "__main__":
    unittest.main()
