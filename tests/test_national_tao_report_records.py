"""Tests for turning Taoyuan report/interpellation PDF links into loader records."""
import hashlib
import json
import unittest
from pathlib import Path

from national.tao_qa import list_report_pdfs, report_pdf_records
from national.loader import normalize

ROOT = Path(__file__).resolve().parents[1]


def tao_source():
    registry = json.loads(
        (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8")
    )
    return next(
        s for s in registry["sources"] if s["national_source_id"] == "N-COUNCIL-TAO"
    )


A = {
    "title": "第20次會議：警察局工作報告及說明",
    "kind": "police_report",
    "uploaded_on": "2026-09-23",
    "url": "https://www.tycc.gov.tw/upload/41/2026092314112461917第20次會議：警察局工作報告及說明.pdf",
}
B = {
    "title": "第24次會議：市政總質詢",
    "kind": "general_interpellation",
    "uploaded_on": None,
    "url": "https://www.tycc.gov.tw/upload/41/第24次會議：市政總質詢.pdf",
}


class ReportPdfRecordsTests(unittest.TestCase):
    def test_two_items_become_two_records(self):
        records = report_pdf_records([A, B])
        self.assertEqual(len(records), 2)
        self.assertEqual(
            records[0],
            {
                "kind": "council_transcript",
                "external_id": "tao-report:"
                + hashlib.sha256(A["url"].encode("utf-8")).hexdigest(),
                "title": A["title"],
                "case_number": "警察局工作報告及說明",
                "event_date": "2026-09-23",
                "official_url": A["url"],
            },
        )
        self.assertEqual(records[1]["case_number"], "市政總質詢")
        self.assertIsNone(records[1]["event_date"])

    def test_records_pass_loader_normalize(self):
        source = tao_source()
        for record in report_pdf_records([A, B]):
            normalized = normalize(source, record)
            self.assertEqual(normalized["jurisdiction"], "桃園市")
            self.assertEqual(normalized["source_id"], "N-COUNCIL-TAO")
            self.assertEqual(normalized["rights_class"], "METADATA_ONLY")
            self.assertEqual(normalized["official_url"], record["official_url"])

    def test_duplicate_urls_keep_first(self):
        records = report_pdf_records([A, dict(A, title="另一個標題")])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["title"], A["title"])

    def test_skips_foreign_url_and_blank_title(self):
        foreign = dict(A, url="https://example.com/upload/41/a.pdf")
        blank = dict(A, title="   ")
        self.assertEqual(report_pdf_records([foreign, blank]), [])

    def test_invalid_uploaded_on_gives_none_event_date(self):
        records = report_pdf_records([dict(A, uploaded_on="2026-02-30")])
        self.assertEqual(len(records), 1)
        self.assertIsNone(records[0]["event_date"])

    def test_works_on_parser_output(self):
        page = (
            '<a href="/upload/41/2026092314112461917'
            '第20次會議：警察局工作報告及說明.pdf">下載</a>'
        )
        records = report_pdf_records(list_report_pdfs(page))
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["event_date"], "2026-09-23")
        self.assertEqual(records[0]["case_number"], "警察局工作報告及說明")
        self.assertEqual(records[0]["official_url"], A["url"])

    def test_errors_and_empty_input(self):
        for bad in (
            None,
            "abc",
            [1],
            [dict(A, url=None)],
            [dict(A, kind="other")],
            [dict(A, uploaded_on=20260923)],
        ):
            with self.assertRaises(ValueError):
                report_pdf_records(bad)
        self.assertEqual(report_pdf_records([]), [])


if __name__ == "__main__":
    unittest.main()
