"""Joint work reports must only contribute identifiable police answers."""
import copy
import hashlib
import json
import unittest
from pathlib import Path
from urllib.parse import quote

from national.loader import normalize
from national.tao_qa import (
    TAO_QA_CASE_NUMBER,
    _is_police_label,
    is_joint_report,
    parse_exchanges,
    report_qa_records,
)

URL = "https://www.tycc.gov.tw/upload/41/20241106000000第16次會議：警察局、新聞處工作報告及說明.pdf"
POLICE_URL = "https://www.tycc.gov.tw/upload/41/第20次會議：警察局工作報告及說明.pdf"
TEXT = (
    "(十六)警察局、新聞處（113 年 10 月 16 日）\n"
    "陳議員雅倫問：請問警察局，酒駕取締件數是多少？\n"
    "廖警察局長答：今年酒駕取締共一千二百件，較去年增加一成。\n"
    "再問：請問新聞處，市政宣導影片的預算編列多少？\n"
    "詹處長答：宣導影片今年編列三百萬元，由本處統一辦理採購。\n"
    "李議員家豪問：請問新聞處，媒體採購案如何控管？\n"
    "林科長答：媒體採購案均依政府採購法辦理，並定期檢討執行成效。\n"
)
PREFIX = "tao-qa:" + hashlib.sha256(URL.encode("utf-8")).hexdigest() + ":"


class JointReportTests(unittest.TestCase):
    def test_records_and_withdrawal(self):
        retracted = []
        records = report_qa_records(TEXT, URL, retracted)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["external_id"], PREFIX + "0")
        self.assertEqual(record["proposer"], "陳雅倫")
        self.assertEqual(record["authority"], "廖警察局長")
        self.assertEqual(record["event_date"], "2024-10-16")
        self.assertEqual(record["case_number"],
                         "第3屆第4次定期會 " + TAO_QA_CASE_NUMBER)
        self.assertEqual(record["title"], "陳雅倫議員問警察局：請問警察局，酒駕取締件數是多少？")
        self.assertEqual(record["outcome"], "今年酒駕取締共一千二百件，較去年增加一成。")
        for value in (record["title"], record["outcome"]):
            for phrase in ("宣導影片", "媒體採購"):
                self.assertNotIn(phrase, value)
        self.assertEqual(retracted, [PREFIX + str(i) for i in (2, 3, 4)])
        report_qa_records(TEXT, URL, retracted)
        self.assertEqual(retracted, [PREFIX + str(i) for i in (2, 3, 4)])

    def test_precinct_chief(self):
        records = report_qa_records(
            TEXT + "王議員小明問：請問桃園分局派出所整修進度？\n"
            "張分局長答：派出所整修工程已完成設計，預計明年動工。", URL
        )
        self.assertEqual(len(records), 2)
        self.assertEqual(records[1]["authority"], "張分局長")

    def test_police_only_unchanged(self):
        records = report_qa_records(TEXT, POLICE_URL)
        exchanges = parse_exchanges(TEXT)
        self.assertEqual(len(records), len(exchanges))
        for record, exchange in zip(records, exchanges):
            self.assertEqual(record["proposer"], exchange["councilor"])
            self.assertEqual(record["authority"], exchange["answerer"])
            self.assertEqual(record["outcome"], exchange["answer_excerpt"])
            self.assertEqual(record["title"], exchange["councilor"] + "議員問警察局：" + exchange["question_excerpt"])
            self.assertTrue(record["external_id"].endswith(":" + str(exchange["turn_index"])))

    def test_joint_report_names_and_labels(self):
        self.assertTrue(is_joint_report(URL))
        self.assertTrue(is_joint_report(quote(URL, safe=":/")))
        for separator in ("、", "，", ",", "及", "與", "和"):
            self.assertTrue(is_joint_report("https://example.test/第16次：警察局" + separator + "新聞處工作報告.pdf"))
        for url in (POLICE_URL, "https://example.test/第37次會議：市政總質詢.pdf", None, 42):
            self.assertFalse(is_joint_report(url))
        for label in ("科長", "林科長", "主任", "處長", "消防局長"):
            self.assertFalse(_is_police_label(label))
        for label in ("廖警察局長", "張分局長"):
            self.assertTrue(_is_police_label(label))

    def test_normalize(self):
        root = Path(__file__).resolve().parents[1]
        registry = json.loads((root / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))
        source = copy.deepcopy(next(s for s in registry["sources"] if s["national_source_id"] == "N-COUNCIL-TAO"))
        source["public_fields"] += ["proposer", "outcome"]
        normalized = normalize(source, report_qa_records(TEXT, URL)[0])
        self.assertEqual(normalized["jurisdiction"], "桃園市")
        self.assertEqual(normalized["official_url"], URL)


if __name__ == "__main__":
    unittest.main()
