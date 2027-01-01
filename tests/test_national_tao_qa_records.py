"""Tests for turning Taoyuan police work-report exchanges into loader records."""
import copy
import hashlib
import json
import unittest
from pathlib import Path

from national.loader import normalize
from national.tao_qa import TAO_QA_CASE_NUMBER, report_qa_records

ROOT = Path(__file__).resolve().parents[1]

URL = "https://www.tycc.gov.tw/upload/41/20260923000000第20次會議：警察局工作報告及說明.pdf"
TEXT = (
    "(二十)警察局（115 年 9 月 3 日）\n"
    "陳議員雅倫問：請說明詐騙案件統計。\n"
    "廖警察局長答：今年詐騙案件較去年同期下降約兩成。\n"
    "再問：請提供各分局數據。\n"
    "廖警察局長答：會後提供各分局完整書面資料與統計數據供參考。\n"
    "黃議員婉如問：酒駕取締？\n"
    "交通警察大隊長答：本大隊持續加強酒駕取締並調整勤務。"
)


def tao_source_with_qa_fields():
    registry = json.loads(
        (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8")
    )
    source = copy.deepcopy(
        next(
            s
            for s in registry["sources"]
            if s["national_source_id"] == "N-COUNCIL-TAO"
        )
    )
    source["public_fields"] += ["proposer", "outcome"]
    return source


class ReportQaRecordsTests(unittest.TestCase):
    def test_merged_records_with_exact_fields(self):
        records = report_qa_records(TEXT, URL)
        self.assertEqual(len(records), 3)
        self.assertEqual(
            records[0],
            {
                "kind": "council_qa",
                "external_id": "tao-qa:"
                + hashlib.sha256(URL.encode("utf-8")).hexdigest()
                + ":0",
                "title": "陳雅倫議員問警察局：請說明詐騙案件統計。…請提供各分局數據。",
                "case_number": "第3屆第8次定期會 " + TAO_QA_CASE_NUMBER,
                "event_date": "2026-09-03",
                "proposer": "陳雅倫",
                "authority": "廖警察局長",
                "outcome": "會後提供各分局完整書面資料與統計數據供參考。",
                "official_url": URL,
            },
        )
        self.assertEqual(records[1]["proposer"], "黃婉如")
        self.assertEqual(records[1]["authority"], "交通警察大隊長")
        self.assertEqual(records[1]["outcome"], "本大隊持續加強酒駕取締並調整勤務。")
        self.assertTrue(records[1]["external_id"].endswith(":4"))
        # 陳雅倫's run also stores the 詐騙 reply as an extra-topic record.
        self.assertTrue(records[2]["external_id"].endswith(":0:詐騙"))
        self.assertEqual(records[2]["proposer"], "陳雅倫")
        self.assertIn("詐騙", records[2]["title"])
        self.assertIn("詐騙", records[2]["outcome"])

    def test_missing_date_gives_none(self):
        records = report_qa_records(
            "陳議員雅倫問：問題內容。\n廖警察局長答：答復內容，將提供完整統計資料供參考。", URL
        )
        self.assertEqual(len(records), 1)
        self.assertIsNone(records[0]["event_date"])

    def test_thin_answer_run_skipped_but_turn_index_kept(self):
        records = report_qa_records(
            "陳議員雅倫問：問題一。\n廖警察局長答：是。\n"
            "黃議員婉如問：問題二。\n廖警察局長答：答復二，將提供完整統計資料供參考。",
            URL,
        )
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["proposer"], "黃婉如")
        self.assertTrue(records[0]["external_id"].endswith(":2"))

    def test_excerpts_capped(self):
        records = report_qa_records(
            "陳議員雅倫問：" + "問" * 300 + "\n廖警察局長答：" + "答" * 300, URL
        )
        self.assertEqual(len(records), 1)
        self.assertEqual(len(records[0]["outcome"]), 120)
        self.assertTrue(records[0]["outcome"].endswith("…"))

    def test_rejects_bad_url(self):
        for bad in (
            None,
            "http://www.tycc.gov.tw/upload/41/a.pdf",
            "https://example.com/upload/41/a.pdf",
            "https://www.tycc.gov.tw/upload/40/a.pdf",
            "https://www.tycc.gov.tw/upload/41/a.doc",
            "https://www.tycc.gov.tw/upload/41/a.pdf?x=1",
        ):
            with self.subTest(url=bad):
                with self.assertRaises(ValueError):
                    report_qa_records(TEXT, bad)

    def test_rejects_non_text(self):
        with self.assertRaises(ValueError):
            report_qa_records(None, URL)

    def test_records_pass_loader_normalize(self):
        source = tao_source_with_qa_fields()
        for record in report_qa_records(TEXT, URL):
            normalized = normalize(source, record)
            self.assertEqual(normalized["jurisdiction"], "桃園市")
            self.assertEqual(normalized["official_url"], URL)


if __name__ == "__main__":
    unittest.main()
