import contextlib
import importlib.util
import io
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("transcripts", ROOT / "scripts/national-transcript-index.py")
cli = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(cli)

MEETINGS = [
    ("11111111-1111-1111-1111-111111111111", "2026-08-31", "4", "8",
     "第4屆第8次定期會", "業務質詢", "警消環衛部分", 2, "2026-09-01T00:00:00+00:00"),
    ("22222222-2222-2222-2222-222222222222", "2025-03-10", "4", "5",
     "第4屆第5次定期會", "市政總質詢", "市政總質詢", 2, "2025-03-11T00:00:00+00:00"),
    ("33333333-3333-3333-3333-333333333333", "2024-05-01", "4", "2",
     "第4屆第2次定期會", "大會", "審議提案", 2, "2024-05-02T00:00:00+00:00"),
]
PARAGRAPHS = [
    ("11111111-1111-1111-1111-111111111111", 0, "吳議員佩芸", "請說明詐騙統計。"),
    ("11111111-1111-1111-1111-111111111111", 1, "警察局吳局長敬田", "今年詐騙下降"),
    ("22222222-2222-2222-2222-222222222222", 0, "陳議員淑華", "甲" * 150 + "詐騙"),
    ("22222222-2222-2222-2222-222222222222", 1, "警察局吳局長敬田", "會加強宣導"),
    ("33333333-3333-3333-3333-333333333333", 0, "吳議員佩芸", "詐騙？"),
    ("33333333-3333-3333-3333-333333333333", 1, "警察局吳局長敬田", "詐騙會處理"),
]


def seed(db):
    db.executemany("INSERT INTO meetings VALUES (?,?,?,?,?,?,?,?,?)", MEETINGS)
    db.executemany("INSERT INTO paragraphs VALUES (?,?,?,?)", PARAGRAPHS)


def dates(rows):
    return [row["date"] for row in rows]


class TimelineTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript(cli.SCHEMA)
        self.addCleanup(self.db.close)
        seed(self.db)

    def test_oldest_first(self):
        self.assertEqual(dates(cli.timeline(self.db, "詐騙")), ["2025-03-10", "2026-08-31"])

    def test_limit(self):
        self.assertEqual(dates(cli.timeline(self.db, "詐騙", limit=1)), ["2025-03-10"])

    def test_councilor(self):
        self.assertEqual(dates(cli.timeline(self.db, "詐騙", councilor="吳佩芸")), ["2026-08-31"])

    def test_date_range(self):
        self.assertEqual(dates(cli.timeline(self.db, "詐騙", start="2026-01-01")), ["2026-08-31"])
        self.assertEqual(dates(cli.timeline(self.db, "詐騙", end="2025-12-31")), ["2025-03-10"])

    def test_no_match_empty(self):
        self.assertEqual(cli.timeline(self.db, "颱風"), [])

    def test_validation(self):
        for keyword in (None, "", "   "):
            with self.subTest(keyword=keyword), self.assertRaises(ValueError):
                cli.timeline(self.db, keyword)
        for limit in (0, 501, True):
            with self.subTest(limit=limit), self.assertRaises(ValueError):
                cli.timeline(self.db, "詐騙", limit=limit)

    def test_cli_timeline(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "x.sqlite"
            db = sqlite3.connect(path)
            try:
                db.executescript(cli.SCHEMA)
                seed(db)
                db.commit()
            finally:
                db.close()
            output = io.StringIO()
            with contextlib.redirect_stdout(output):
                code = cli.main(["timeline", "詐騙", "--db", str(path)])
            self.assertEqual(code, 0)
            result = json.loads(output.getvalue())
            self.assertEqual(dates(result), ["2025-03-10", "2026-08-31"])
            self.assertTrue(result[0]["official_url"].endswith(
                "/meeting-records/22222222-2222-2222-2222-222222222222"))


if __name__ == "__main__":
    unittest.main()
