"""Tests for turning Taoyuan general-interpellation exchanges into police-only records."""
import copy
import hashlib
import json
import unittest
from pathlib import Path

from national.loader import normalize
from national.tao_qa import (
    TAO_GI_QA_CASE_NUMBER,
    interpellation_qa_records,
    report_qa_records,
)

ROOT = Path(__file__).resolve().parents[1]

URL = "https://www.tycc.gov.tw/upload/41/2026101915084497550第37次會議：市政總質詢.pdf"
TEXT = (
    "第37次會議：市政總質詢（115 年 9 月 30 日）\n"
    "李議員家興問：請說明捷運進度。\n"
    "捷運工程局長答：預計明年通車。\n"
    "再問：交通事故改善？\n"
    "王警察局長答：本局已加強路口執法並增設測速照相與宣導。\n"
    "張議員美玲問：詐騙防制成效？\n"
    "王警察局長答：會後提供完整書面資料與統計數據供參考。"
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


class InterpellationQaRecordsTests(unittest.TestCase):
    def test_two_police_records_with_exact_fields(self):
        records = interpellation_qa_records(TEXT, URL)
        self.assertEqual(len(records), 2)
        self.assertEqual(
            records[0],
            {
                "kind": "council_qa",
                "external_id": "tao-gi-qa:"
                + hashlib.sha256(URL.encode("utf-8")).hexdigest()
                + ":2",
                "title": "李家興議員問警察局：交通事故改善？",
                "case_number": "第3屆第8次定期會 市政總質詢",
                "event_date": "2026-09-30",
                "proposer": "李家興",
                "authority": "王警察局長",
                "outcome": "本局已加強路口執法並增設測速照相與宣導。",
                "official_url": URL,
            },
        )
        self.assertTrue(records[1]["external_id"].endswith(":4"))
        self.assertEqual(records[1]["proposer"], "張美玲")
        self.assertEqual(records[1]["outcome"], "會後提供完整書面資料與統計數據供參考。")

    def test_case_number_constant(self):
        self.assertEqual(TAO_GI_QA_CASE_NUMBER, "市政總質詢")

    def test_non_police_answer_only_returns_empty(self):
        records = interpellation_qa_records(
            "李議員家興問：問題。\n捷運工程局長答：本局已加強宣導並調整號誌時制秒數。", URL
        )
        self.assertEqual(records, [])

    def test_missing_date_gives_none(self):
        records = interpellation_qa_records(
            "李議員家興問：問題內容。\n王警察局長答：答復內容，將提供完整統計資料供參考。", URL
        )
        self.assertEqual(len(records), 1)
        self.assertIsNone(records[0]["event_date"])

    def test_excerpts_capped(self):
        records = interpellation_qa_records(
            "李議員家興問：" + "問" * 300 + "\n王警察局長答：" + "答" * 300, URL
        )
        self.assertEqual(len(records), 1)
        self.assertEqual(len(records[0]["outcome"]), 120)
        self.assertTrue(records[0]["outcome"].endswith("…"))
        question_part = records[0]["title"].split("議員問警察局：", 1)[1]
        self.assertLessEqual(len(question_part), 120)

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
                    interpellation_qa_records(TEXT, bad)

    def test_rejects_non_text(self):
        with self.assertRaises(ValueError):
            interpellation_qa_records(None, URL)

    def test_records_pass_loader_normalize(self):
        source = tao_source_with_qa_fields()
        for record in interpellation_qa_records(TEXT, URL):
            normalized = normalize(source, record)
            self.assertEqual(normalized["jurisdiction"], "桃園市")
            self.assertEqual(normalized["official_url"], URL)

    def test_report_qa_records_keeps_all_answerers(self):
        records = report_qa_records(TEXT, URL)
        self.assertEqual(len(records), 2)
        for record in records:
            self.assertTrue(record["external_id"].startswith("tao-qa:"))


if __name__ == "__main__":
    unittest.main()
