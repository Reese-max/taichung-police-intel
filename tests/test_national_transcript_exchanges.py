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
     "第4屆第8次定期會", "業務質詢", "警消環衛部分", 5, "2026-09-01T00:00:00+00:00"),
    ("22222222-2222-2222-2222-222222222222", "2025-03-10", "4", "5",
     "第4屆第5次定期會", "市政總質詢", "第5次會議", 2, "2025-03-11T00:00:00+00:00"),
    ("33333333-3333-3333-3333-333333333333", "2026-09-01", "4", "9",
     "第4屆第9次定期會", "大會", "第9次會議", 2, "2026-09-02T00:00:00+00:00"),
]
PARAGRAPHS = [
    ("11111111-1111-1111-1111-111111111111", 0, "主席(張議長清照)", "開會"),
    ("11111111-1111-1111-1111-111111111111", 1, "吳議員佩芸", "請說明詐騙統計。"),
    ("11111111-1111-1111-1111-111111111111", 2, "警察局吳局長敬田", "今年下降"),
    ("11111111-1111-1111-1111-111111111111", 3, "陳議員淑華", "監視器？"),
    ("11111111-1111-1111-1111-111111111111", 4, "警察局吳局長敬田", "會後提供"),
    ("22222222-2222-2222-2222-222222222222", 0, "吳議員佩芸", "酒駕取締？"),
    ("22222222-2222-2222-2222-222222222222", 1, "警察局吳局長敬田", "加強取締"),
    ("33333333-3333-3333-3333-333333333333", 0, "吳議員佩芸", "問"),
    ("33333333-3333-3333-3333-333333333333", 1, "警察局吳局長敬田", "答"),
]


def seed(db):
    db.executemany("INSERT INTO meetings VALUES (?,?,?,?,?,?,?,?,?)", MEETINGS)
    db.executemany("INSERT INTO paragraphs VALUES (?,?,?,?)", PARAGRAPHS)


class ExchangeTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript(cli.SCHEMA)
        self.addCleanup(self.db.close)
        seed(self.db)

    def test_lists_paired_exchanges_in_date_order(self):
        result = cli.exchanges(self.db)
        self.assertEqual([(row["date"], row["question_ordinal"]) for row in result],
                         [("2026-08-31", 1), ("2026-08-31", 3), ("2025-03-10", 0)])
        self.assertEqual(result[0], {
            "date": "2026-08-31",
            "sessionDisplay": "第4屆第8次定期會",
            "meetingTypeName": "業務質詢",
            "name": "警消環衛部分",
            "councilor": "吳佩芸",
            "question_ordinal": 1,
            "question_excerpt": "請說明詐騙統計。",
            "answerer": "警察局吳局長敬田",
            "answer_ordinal": 2,
            "answer_excerpt": "今年下降",
            "official_url": "https://yishi.tccc.gov.tw/meeting-records/"
                            "11111111-1111-1111-1111-111111111111",
        })

    def test_filters_by_councilor(self):
        result = cli.exchanges(self.db, councilor="吳佩芸")
        self.assertEqual([row["date"] for row in result], ["2026-08-31", "2025-03-10"])
        self.assertTrue(all(row["councilor"] == "吳佩芸" for row in result))

    def test_filters_by_date_range(self):
        result = cli.exchanges(self.db, start="2026-01-01")
        self.assertEqual(len(result), 2)
        self.assertTrue(all(row["date"] == "2026-08-31" for row in result))
        result = cli.exchanges(self.db, end="2025-12-31")
        self.assertEqual([row["date"] for row in result], ["2025-03-10"])

    def test_limit_stops_collection(self):
        result = cli.exchanges(self.db, limit=1)
        self.assertEqual(result, [cli.exchanges(self.db)[0]])

    def test_councilor_and_end_with_no_match_returns_empty(self):
        self.assertEqual(cli.exchanges(self.db, councilor="陳淑華", end="2025-12-31"), [])

    def test_validation(self):
        for kwargs in ({"limit": 0}, {"limit": 501}, {"limit": True},
                       {"councilor": "吳"}, {"councilor": "abc"}, {"councilor": ""},
                       {"start": "2026-02-30"},
                       {"start": "2026-09-01", "end": "2026-08-01"}):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError):
                cli.exchanges(self.db, **kwargs)

    def test_cli_exchanges_outputs_json(self):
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
                code = cli.main(["exchanges", "--db", str(path), "--councilor", "陳淑華"])
            self.assertEqual(code, 0)
            result = json.loads(output.getvalue())
            self.assertEqual(len(result), 1)
            self.assertEqual(result[0]["answer_excerpt"], "會後提供")


if __name__ == "__main__":
    unittest.main()
