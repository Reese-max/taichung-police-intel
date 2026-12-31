"""A short follow-up question keeps the councilor's earlier question as
context so the stored title still says what was asked."""
import copy
import hashlib
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch

from national.adapters.txg_qa import TxgQaAdapter
from national.answer_audit import audit_record, txg_document
from national.store import ROOT
from national.tao_qa import interpellation_qa_records
from national.tnn_qa import proceedings_qa_records
from national.txg_qa import pair_police_exchanges

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

MEETING_ID = "0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f"
TAO_URL = "https://www.tycc.gov.tw/upload/41/x.pdf"
TNN_URL = "https://www.tncc.gov.tw/warehouse/ORCA/x.pdf"

Q_DORM = "豐原分局的宿舍已經很老舊，警察局有沒有編列改建的預算？"
A_ACK = "有的。"
Q_SHORT = "局長，什麼時候可以完工？"
A_DORM = "工程預定明年六月完成，之後會協助同仁分批搬遷入住。"
EXPECTED = Q_DORM + "…" + Q_SHORT

DORM_PARAGRAPHS = [
    {"ordinal": 0, "speaker": "陳議員雅倫", "content": Q_DORM},
    {"ordinal": 1, "speaker": "警察局局長", "content": A_ACK},
    {"ordinal": 2, "speaker": "陳議員雅倫", "content": Q_SHORT},
    {"ordinal": 3, "speaker": "警察局局長", "content": A_DORM},
]

DORM_TAO = (
    "陳議員雅倫問：" + Q_DORM + "\n"
    + "警察局長答：" + A_ACK + "\n"
    + "再問：" + Q_SHORT + "\n"
    + "警察局長答：" + A_DORM
)

DORM_TNN = (
    "陳議員雅倫：" + Q_DORM + "\n"
    + "警察局方局長仰寧：" + A_ACK + "\n"
    + "陳議員雅倫：" + Q_SHORT + "\n"
    + "警察局方局長仰寧：" + A_DORM
)


def paragraphs(*contents, councilor="陳議員雅倫", answerer="警察局局長"):
    """Alternate councilor/police paragraphs from text pairs."""
    rows = []
    for index, content in enumerate(contents):
        speaker = councilor if index % 2 == 0 else answerer
        rows.append({"ordinal": index, "speaker": speaker,
                     "content": content})
    return rows


class TaichungShortQuestionContextTests(unittest.TestCase):
    def _meeting_records(self, rows):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        adapter = TxgQaAdapter(source, session=Mock(headers={}),
                               today=date(2026, 8, 10), lookback_days=30)
        payload = {"success": True, "data": {
            "proceedingsId": MEETING_ID,
            "meetingTypeName": "業務質詢",
            "sessionDisplay": "第4屆第9次定期會",
            "proceedingContents": [
                {"speaker": {"name": row["speaker"]},
                 "content": row["content"], "isDeleted": False}
                for row in rows
            ],
        }}
        with patch.object(adapter, "request", return_value=payload):
            records = adapter._meeting_records(MEETING_ID, "2026-08-31")
        return records, adapter

    def test_adapter_joins_the_earlier_question(self):
        records, adapter = self._meeting_records(DORM_PARAGRAPHS)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertTrue(record["title"].endswith(EXPECTED))
        self.assertTrue(record["external_id"].endswith(":0"))
        self.assertEqual(record["outcome"], A_DORM)
        self.assertNotIn(record["external_id"], adapter.retracted_ids)

    def test_pairing_without_context_keeps_the_short_question(self):
        exchange, = pair_police_exchanges(DORM_PARAGRAPHS)
        self.assertEqual(exchange["question_excerpt"], Q_SHORT)

    def test_conflict_keeps_the_short_question(self):
        rows = paragraphs(
            "請問局長，科技執法今年新增幾處，選址的原則又是什麼？",
            "好的。",
            "局長，什麼時候可以提供？",
            "詐欺案件今年受理三千二百件，本局會持續加強攔阻與宣導。")
        exchange, = pair_police_exchanges(rows, context=True)
        self.assertEqual(exchange["question_excerpt"],
                         "局長，什麼時候可以提供？")

    def test_long_earlier_turn_is_cut_and_keeps_the_topic(self):
        earlier = "宿舍周邊的" + "生活品質與安全維護事項，" * 30 + "請局長說明。"
        self.assertGreaterEqual(len(earlier), 300)
        exchange, = pair_police_exchanges(
            paragraphs(earlier, A_ACK, Q_SHORT, A_DORM), context=True)
        question = exchange["question_excerpt"]
        self.assertLessEqual(len(question), 120)
        self.assertIn("宿舍", question)
        self.assertTrue(question.endswith(Q_SHORT))

    def test_courtesy_turn_is_skipped_for_context(self):
        rows = [
            {"ordinal": 0, "speaker": "陳議員雅倫", "content": Q_DORM},
            {"ordinal": 1, "speaker": "陳議員雅倫", "content": "好。"},
            {"ordinal": 2, "speaker": "陳議員雅倫", "content": Q_SHORT},
            {"ordinal": 3, "speaker": "警察局局長", "content": A_DORM},
        ]
        exchange, = pair_police_exchanges(rows, context=True)
        self.assertEqual(exchange["question_excerpt"], EXPECTED)

    def test_other_councilors_turn_is_not_used(self):
        rows = [
            {"ordinal": 0, "speaker": "黃議員婉如", "content": Q_DORM},
            {"ordinal": 1, "speaker": "陳議員雅倫", "content": Q_SHORT},
            {"ordinal": 2, "speaker": "警察局局長", "content": A_DORM},
        ]
        exchange, = pair_police_exchanges(rows, context=True)
        self.assertEqual(exchange["question_excerpt"], Q_SHORT)

    def test_only_turn_short_question_is_unchanged(self):
        exchange, = pair_police_exchanges(
            [{"ordinal": 0, "speaker": "陳議員雅倫", "content": "監視器案。"},
             {"ordinal": 1, "speaker": "警察局局長", "content": A_DORM}],
            context=True)
        self.assertEqual(exchange["question_excerpt"], "監視器案。")

    def test_topic_naming_short_question_is_unchanged(self):
        exchange, = pair_police_exchanges(
            paragraphs(Q_DORM, A_ACK, "科技執法的違規件數呢？", A_DORM),
            context=True)
        self.assertEqual(exchange["question_excerpt"], "科技執法的違規件數呢？")

    def test_substantive_question_is_unchanged(self):
        question = "請問局長這個案子的辦理進度到底如何？"
        exchange, = pair_police_exchanges(
            paragraphs(Q_DORM, A_ACK, question, A_DORM), context=True)
        self.assertEqual(exchange["question_excerpt"], question)


class OtherCitiesShortQuestionContextTests(unittest.TestCase):
    def test_taoyuan_interpellation_joins_the_earlier_question(self):
        records = interpellation_qa_records(DORM_TAO, TAO_URL)
        self.assertEqual(len(records), 1)
        self.assertTrue(records[0]["title"].endswith(EXPECTED))

    def test_tainan_proceedings_joins_the_earlier_question(self):
        records = proceedings_qa_records([DORM_TNN], TNN_URL)
        self.assertEqual(len(records), 1)
        self.assertTrue(records[0]["title"].endswith(EXPECTED))


class AuditJoinedQuestionTests(unittest.TestCase):
    def _document(self):
        return txg_document({
            "date": "中華民國115年08月31日星期一",
            "proceedingContents": [
                {"speaker": {"name": row["speaker"]}, "isDeleted": False,
                 "content": row["content"]}
                for row in DORM_PARAGRAPHS
            ],
        })

    def _record(self, question):
        return {"kind": "council_qa",
                "external_id": "txg-qa:" + MEETING_ID + ":0",
                "title": "陳雅倫議員問警察局：" + question,
                "event_date": "2026-08-31", "outcome": A_DORM,
                "official_url": "https://yishi.tccc.gov.tw/meeting-records/"
                                + MEETING_ID}

    def test_joined_question_parts_are_found(self):
        findings = audit_record(self._record(EXPECTED), self._document())
        self.assertEqual(findings, [])

    def test_a_missing_part_reports_question_not_found(self):
        findings = audit_record(
            self._record("原文沒有這一段提問。…" + Q_SHORT), self._document())
        self.assertIn("question_not_found",
                      [finding["kind"] for finding in findings])


if __name__ == "__main__":
    unittest.main()
