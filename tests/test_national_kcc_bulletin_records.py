"""Tests for turning Kaohsiung BulletinDraft catalog rows into loader records."""
import hashlib
import json
import unittest
from pathlib import Path

from national.kcc_bulletin import bulletin_draft_records, list_bulletin_drafts
from national.loader import normalize

ROOT = Path(__file__).resolve().parents[1]


def khh_source():
    registry = json.loads(
        (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8")
    )
    return next(
        s for s in registry["sources"] if s["national_source_id"] == "N-COUNCIL-KHH"
    )


A = {
    "date": "2026-09-23",
    "category": "警消衛環",
    "label": "115/09/23 各部門業務質詢及答復 第4屆第8次定期大會第23次會議--警消衛環部門業務報告與質詢",
    "url": "https://cissearch.kcc.gov.tw/Common/FileDownload.ashx"
    "?path=/Upload/Attachment/BulletinDraft/7941/&filename=a.pdf",
}
B = {
    "date": None,
    "category": "市政總質詢",
    "label": "市政總質詢及答復",
    "url": "https://cissearch.kcc.gov.tw/Common/FileDownload.ashx"
    "?path=/Upload/Attachment/BulletinDraft/7000/&filename=b.pdf",
}


class BulletinDraftRecordsTests(unittest.TestCase):
    def test_two_drafts_become_two_records(self):
        records = bulletin_draft_records([A, B])
        self.assertEqual(len(records), 2)
        self.assertEqual(
            records[0],
            {
                "kind": "council_transcript",
                "external_id": "khh-bulletin:"
                + hashlib.sha256(A["url"].encode("utf-8")).hexdigest(),
                "title": A["label"],
                "case_number": "質詢答復譯文稿（警消衛環）",
                "event_date": "2026-09-23",
                "official_url": A["url"],
            },
        )
        self.assertIsNone(records[1]["event_date"])
        self.assertEqual(records[1]["case_number"], "質詢答復譯文稿（市政總質詢）")

    def test_records_pass_loader_normalize(self):
        source = khh_source()
        for record in bulletin_draft_records([A, B]):
            normalized = normalize(source, record)
            self.assertEqual(normalized["jurisdiction"], "高雄市")
            self.assertEqual(normalized["source_id"], "N-COUNCIL-KHH")
            self.assertEqual(normalized["rights_class"], "METADATA_ONLY")
            self.assertEqual(normalized["official_url"], record["official_url"])

    def test_duplicate_urls_keep_first(self):
        records = bulletin_draft_records([A, dict(A, label="另一個標題")])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["title"], A["label"])

    def test_skips_foreign_url_and_blank_label(self):
        foreign = dict(A, url="https://example.com/Common/FileDownload.ashx?x=1")
        blank = dict(A, label="   ")
        self.assertEqual(bulletin_draft_records([foreign, blank]), [])

    def test_works_on_parser_output(self):
        page = (
            "<table><tr>"
            "<td>115/09/23</td>"
            "<td>警消衛環部門業務質詢</td>"
            '<td><a href="/Common/FileDownload.ashx?path=/Upload/Attachment/'
            'BulletinDraft/7941/&amp;filename=a.pdf">下載</a></td>'
            "</tr></table>"
        )
        records = bulletin_draft_records(list_bulletin_drafts(page))
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["event_date"], "2026-09-23")
        self.assertEqual(records[0]["official_url"], A["url"])

    def test_errors_and_empty_input(self):
        for bad in (None, "abc", [1], [dict(A, url=None)], [dict(A, date=20260923)]):
            with self.assertRaises(ValueError):
                bulletin_draft_records(bad)
        self.assertEqual(bulletin_draft_records([]), [])


if __name__ == "__main__":
    unittest.main()
