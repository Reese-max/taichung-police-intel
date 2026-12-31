"""A councilor's question pairs only with a police reply on the same topic."""
import copy
import hashlib
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch

from national.adapters.tao_qa import TaoQaAdapter, qa_source as tao_qa_source
from national.adapters.txg_qa import TxgQaAdapter
from national.store import ROOT
from national.tao_qa import interpellation_qa_records, report_qa_records
from national.txg_qa import pair_police_exchanges

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

URL = "https://www.tycc.gov.tw/upload/41/x.pdf"
URL_HASH = hashlib.sha256(URL.encode("utf-8")).hexdigest()
MEETING_ID = "0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f"

HEADER = "第37次會議：市政總質詢（115 年 9 月 30 日）\n"
TRAFFIC_Q = "請問局長，科技執法今年新增幾處？"
TRAFFIC_A = "科技執法今年新增十二處，以事故熱點優先設置。"
FRAUD_Q = "詐欺案件的件數跟財損為何一直增加，有沒有具體的數字可以說明。"
FRAUD_A = ("詐欺案件今年1到8月受理3,200件，財損較去年同期減少兩成，"
           "本局會持續加強攔阻與宣導。")

DROP_TEXT = (HEADER
             + "陳議員雅倫問：" + TRAFFIC_Q + "\n"
             + "廖警察局長答：" + FRAUD_A)

DROP_PARAGRAPHS = [
    {"ordinal": 0, "speaker": "陳議員雅倫", "content": TRAFFIC_Q},
    {"ordinal": 1, "speaker": "警察局局長", "content": FRAUD_A},
]


def case_text(followup):
    return (HEADER
            + "陳議員雅倫問：" + TRAFFIC_Q + "\n"
            + "廖警察局長答：" + TRAFFIC_A + "\n"
            + "再問：" + followup + "\n"
            + "廖警察局長答：" + FRAUD_A)


class TaoyuanTopicPairingTests(unittest.TestCase):
    def test_followup_on_the_replys_topic_is_paired(self):
        # The 科技執法 first question is also stored as an extra-topic record.
        records = interpellation_qa_records(case_text(FRAUD_Q), URL)
        self.assertEqual(len(records), 2)
        record = records[0]
        self.assertIn("詐欺", record["title"])
        self.assertNotIn("科技執法", record["title"])
        self.assertTrue(record["outcome"].startswith("詐欺案件"))
        self.assertTrue(record["external_id"].endswith(":0"))
        self.assertTrue(records[1]["external_id"].endswith(":0:科技執法"))

    def test_topic_free_followup_is_used_with_the_unchanged_reply(self):
        followup = "那今年的件數跟財損到底各是多少，請說明清楚。"
        records = interpellation_qa_records(case_text(followup), URL)
        self.assertEqual(len(records), 2)
        record = records[0]
        self.assertEqual(record["title"],
                         "陳雅倫議員問警察局：" + followup)
        self.assertTrue(record["outcome"].startswith("詐欺案件"))
        self.assertTrue(records[1]["external_id"].endswith(":0:科技執法"))

    def test_same_topic_followup_keeps_the_matching_reply(self):
        record, = interpellation_qa_records(
            case_text("科技執法的違規件數呢？"), URL)
        self.assertIn("科技執法", record["title"])
        self.assertIn("科技執法", record["outcome"])
        self.assertNotIn("詐欺", record["outcome"])

    def test_off_topic_reply_drops_the_run_and_retracts_the_id(self):
        for function, prefix in ((report_qa_records, "tao-qa:"),
                                 (interpellation_qa_records, "tao-gi-qa:")):
            with self.subTest(function=function.__name__):
                retracted = []
                self.assertEqual(
                    function(DROP_TEXT, URL, retracted=retracted), [])
                self.assertEqual(retracted, [prefix + URL_HASH + ":0"])

    def test_long_turn_excerpts_anchor_on_the_shared_family(self):
        question = ("請問局長，科技執法今年新增幾處？"
                    + "本席關心用路人安全。" * 12
                    + "另外詐欺案件財損多少？")
        reply = ("詐欺案件財損較去年同期減少兩成。"
                 + "相關數字會後提供議員參考。" * 12
                 + "科技執法今年新增十二處。")
        text = (HEADER + "陳議員雅倫問：" + question
                + "\n廖警察局長答：" + reply)
        # The question's tail 詐欺 part is also stored as an extra-topic record.
        records = interpellation_qa_records(text, URL)
        self.assertEqual(len(records), 2)
        record = records[0]
        self.assertIn("科技執法", record["title"])
        self.assertIn("科技執法", record["outcome"])
        question_part = record["title"].split("議員問警察局：", 1)[1]
        self.assertLessEqual(len(question_part), 120)
        self.assertLessEqual(len(record["outcome"]), 120)
        self.assertTrue(records[1]["external_id"].endswith(":0:詐騙"))

    def test_same_family_wording_is_kept(self):
        text = (HEADER
                + "陳議員雅倫問：請問局長，行人安全如何改善？\n"
                + "廖警察局長答：本局持續以科技執法取締路口違規並加強宣導工作。")
        record, = interpellation_qa_records(text, URL)
        self.assertEqual(
            record["title"],
            "陳雅倫議員問警察局：請問局長，行人安全如何改善？")
        self.assertEqual(
            record["outcome"], "本局持續以科技執法取締路口違規並加強宣導工作。")


class TaichungTopicPairingTests(unittest.TestCase):
    def test_dropped_run_marks_its_first_index(self):
        dropped = []
        self.assertEqual(
            pair_police_exchanges(DROP_PARAGRAPHS, dropped=dropped), [])
        self.assertEqual(dropped, [0])

    def test_meeting_records_retracts_the_dropped_id(self):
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
                for row in DROP_PARAGRAPHS
            ],
        }}
        with patch.object(adapter, "request", return_value=payload):
            records = adapter._meeting_records(MEETING_ID, "2026-08-31")
        self.assertEqual(records, [])
        self.assertEqual(adapter.retracted_ids,
                         ["txg-qa:" + MEETING_ID + ":0"])


class TaoQaAdapterRetractionTests(unittest.TestCase):
    PDF_URL = ("https://www.tycc.gov.tw/upload/41/"
               "2026101915084497550第37次會議：市政總質詢.pdf")
    PAGE = ('<html><body><a href="/upload/41/'
            '2026101915084497550第37次會議：市政總質詢.pdf">市政總質詢</a>'
            "</body></html>")

    def test_dropped_id_is_exposed_and_the_next_fetch_starts_empty(self):
        source = tao_qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TAO"]))
        adapter = TaoQaAdapter(source, session=Mock(headers={}))
        expected = ("tao-gi-qa:"
                    + hashlib.sha256(self.PDF_URL.encode("utf-8")).hexdigest()
                    + ":0")
        with patch.object(adapter, "response",
                          side_effect=[Mock(content=self.PAGE.encode("utf-8")),
                                       Mock(content=b"%PDF-1")]), \
                patch("national.adapters.tao_qa.pdf_text",
                      return_value=DROP_TEXT):
            records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertEqual(adapter.retracted_ids, [expected])
        good = (HEADER + "陳議員雅倫問：" + TRAFFIC_Q
                + "\n廖警察局長答：" + TRAFFIC_A)
        with patch.object(adapter, "response",
                          side_effect=[Mock(content=self.PAGE.encode("utf-8")),
                                       Mock(content=b"%PDF-2")]), \
                patch("national.adapters.tao_qa.pdf_text", return_value=good):
            records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 1)
        self.assertEqual(adapter.retracted_ids, [])


if __name__ == "__main__":
    unittest.main()
