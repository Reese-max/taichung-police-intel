"""Tests for turning New Taipei BookAnnex written-interpellation rows into loader records."""
import hashlib
import json
import unittest
from pathlib import Path

from national.loader import normalize
from national.ntp_annex import (
    list_written_interpellation_pdfs,
    written_interpellation_records,
)

ROOT = Path(__file__).resolve().parents[1]


def nwt_source():
    registry = json.loads(
        (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8")
    )
    return next(
        s for s in registry["sources"] if s["national_source_id"] == "N-COUNCIL-NWT"
    )


A = {
    "title": "8月3日王議員明哲個人書面質詢及答復",
    "councilor": "王明哲",
    "month_day": "08-03",
    "has_reply": True,
    "url": "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/a.pdf",
}
B = {
    "title": "書面質詢彙編",
    "councilor": None,
    "month_day": None,
    "has_reply": False,
    "url": "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/b.pdf",
}


class WrittenInterpellationRecordsTests(unittest.TestCase):
    def test_two_items_become_two_records(self):
        records = written_interpellation_records([A, B], 2021)
        self.assertEqual(len(records), 2)
        self.assertEqual(
            records[0],
            {
                "kind": "council_written_interpellation",
                "external_id": "ntp-annex:"
                + hashlib.sha256(A["url"].encode("utf-8")).hexdigest(),
                "title": A["title"],
                "case_number": "議員個人書面質詢及答復",
                "event_date": "2021-08-03",
                "official_url": A["url"],
            },
        )
        self.assertIsNone(records[1]["event_date"])
        self.assertEqual(records[1]["case_number"], "議員個人書面質詢")

    def test_records_pass_loader_normalize(self):
        source = nwt_source()
        for record in written_interpellation_records([A, B], 2021):
            normalized = normalize(source, record)
            self.assertEqual(normalized["jurisdiction"], "新北市")
            self.assertEqual(normalized["source_id"], "N-COUNCIL-NWT")
            self.assertEqual(normalized["rights_class"], "METADATA_ONLY")
            self.assertEqual(normalized["official_url"], record["official_url"])

    def test_invalid_month_day_gives_none(self):
        records = written_interpellation_records([dict(A, month_day="02-30")], 2021)
        self.assertIsNone(records[0]["event_date"])

    def test_duplicate_urls_keep_first(self):
        records = written_interpellation_records([A, dict(A, title="另一個")], 2021)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["title"], A["title"])

    def test_skips_foreign_url_and_blank_title(self):
        foreign = dict(A, url="https://example.com/Mam/BookAnnex/x.pdf")
        blank = dict(A, title="   ")
        self.assertEqual(written_interpellation_records([foreign, blank], 2021), [])

    def test_works_on_parser_output(self):
        page = (
            '<a href="/Mam/BookAnnex/202108/a.pdf">'
            "8月3日王議員明哲個人書面質詢及答復</a>"
        )
        records = written_interpellation_records(
            list_written_interpellation_pdfs(page), 2021
        )
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["event_date"], "2021-08-03")
        self.assertEqual(records[0]["official_url"], A["url"])

    def test_errors_and_empty_input(self):
        for bad in (
            None,
            "abc",
            [1],
            [dict(A, url=None)],
            [dict(A, month_day=803)],
            [dict(A, has_reply="yes")],
        ):
            with self.assertRaises(ValueError):
                written_interpellation_records(bad, 2021)
        for bad_year in (True, "2021", 1800):
            with self.assertRaises(ValueError):
                written_interpellation_records([A], bad_year)
        self.assertEqual(written_interpellation_records([], 2021), [])


if __name__ == "__main__":
    unittest.main()
