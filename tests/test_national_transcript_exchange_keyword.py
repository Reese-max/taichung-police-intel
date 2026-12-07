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
]
PARAGRAPHS = [
    ("11111111-1111-1111-1111-111111111111", 0, "吳議員佩芸", "請說明詐騙統計。"),
    ("11111111-1111-1111-1111-111111111111", 1, "警察局吳局長敬田", "今年下降"),
    ("11111111-1111-1111-1111-111111111111", 2, "陳議員淑華", "甲" * 150 + "監視器"),
    ("11111111-1111-1111-1111-111111111111", 3, "警察局吳局長敬田", "乙" * 150 + "會後提供"),
    ("11111111-1111-1111-1111-111111111111", 4, "陳議員淑華", "酒駕？"),
    ("11111111-1111-1111-1111-111111111111", 5, "警察局吳局長敬田", "加強ABC取締"),
]


def seed(db):
    db.executemany("INSERT INTO meetings VALUES (?,?,?,?,?,?,?,?,?)", MEETINGS)
    db.executemany("INSERT INTO paragraphs VALUES (?,?,?,?)", PARAGRAPHS)


def ordinals(rows):
    return [row["question_ordinal"] for row in rows]


class ExchangeKeywordTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript(cli.SCHEMA)
        self.addCleanup(self.db.close)
        seed(self.db)

    def test_no_keyword_returns_all(self):
        self.assertEqual(len(cli.exchanges(self.db)), 3)

    def test_keyword_in_question(self):
        self.assertEqual(ordinals(cli.exchanges(self.db, keyword="詐騙")), [0])

    def test_keyword_beyond_question_excerpt(self):
        self.assertEqual(ordinals(cli.exchanges(self.db, keyword="監視器")), [2])

    def test_keyword_beyond_answer_excerpt(self):
        self.assertEqual(ordinals(cli.exchanges(self.db, keyword="會後提供")), [2])

    def test_case_insensitive_and_stripped(self):
        self.assertEqual(ordinals(cli.exchanges(self.db, keyword="  abc ")), [4])

    def test_no_match_empty(self):
        self.assertEqual(cli.exchanges(self.db, keyword="颱風"), [])

    def test_keyword_with_councilor_and_limit(self):
        result = cli.exchanges(self.db, keyword="取締", councilor="陳淑華", limit=1)
        self.assertEqual(ordinals(result), [4])

    def test_validation(self):
        for keyword in ("", "   ", "a" * 51, "a\0b", 5):
            with self.subTest(keyword=keyword), self.assertRaises(ValueError):
                cli.exchanges(self.db, keyword=keyword)

    def test_cli_keyword(self):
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
                code = cli.main(["exchanges", "--db", str(path), "--keyword", "監視器"])
            self.assertEqual(code, 0)
            result = json.loads(output.getvalue())
            self.assertEqual(len(result), 1)
            self.assertEqual(result[0]["councilor"], "陳淑華")


if __name__ == "__main__":
    unittest.main()
