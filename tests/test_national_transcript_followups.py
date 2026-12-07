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
     "第4屆第8次定期會", "業務質詢", "警消環衛部分", 7, "2026-09-01T00:00:00+00:00"),
    ("22222222-2222-2222-2222-222222222222", "2025-03-10", "4", "5",
     "第4屆第5次定期會", "市政總質詢", "第5次會議", 2, "2025-03-11T00:00:00+00:00"),
    ("33333333-3333-3333-3333-333333333333", "2026-09-01", "4", "9",
     "第4屆第9次定期會", "大會", "第9次會議", 2, "2026-09-02T00:00:00+00:00"),
]
PARAGRAPHS = [
    ("11111111-1111-1111-1111-111111111111", 0, "吳議員佩芸", "請說明詐騙統計。"),
    ("11111111-1111-1111-1111-111111111111", 1, "警察局吳局長敬田", "今年下降"),
    ("11111111-1111-1111-1111-111111111111", 2, "陳議員淑華", "監視器？"),
    ("11111111-1111-1111-1111-111111111111", 3, "警察局吳局長敬田", "會後提供書面資料"),
    ("11111111-1111-1111-1111-111111111111", 4, "林議員碧秀", "路燈？"),
    ("11111111-1111-1111-1111-111111111111", 5, "警察局吳局長敬田", "甲" * 150),
    ("11111111-1111-1111-1111-111111111111", 6, "警察局交通警察大隊長", "本案送市府研究辦理"),
    ("22222222-2222-2222-2222-222222222222", 0, "吳議員佩芸", "酒駕取締？"),
    ("22222222-2222-2222-2222-222222222222", 1, "警察局吳局長敬田", "將再向議員報告"),
    ("33333333-3333-3333-3333-333333333333", 0, "吳議員佩芸", "問"),
    ("33333333-3333-3333-3333-333333333333", 1, "警察局吳局長敬田", "會後提供"),
]


def seed(db):
    db.executemany("INSERT INTO meetings VALUES (?,?,?,?,?,?,?,?,?)", MEETINGS)
    db.executemany("INSERT INTO paragraphs VALUES (?,?,?,?)", PARAGRAPHS)


class FollowupsTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript(cli.SCHEMA)
        self.addCleanup(self.db.close)
        seed(self.db)

    def test_lists_followups_in_date_order(self):
        self.assertEqual([row["councilor"] for row in cli.followups(self.db)],
                         ["陳淑華", "林碧秀", "吳佩芸"])

    def test_first_row_shape(self):
        self.assertEqual(cli.followups(self.db)[0], {
            "date": "2026-08-31",
            "sessionDisplay": "第4屆第8次定期會",
            "meetingTypeName": "業務質詢",
            "name": "警消環衛部分",
            "councilor": "陳淑華",
            "question_ordinal": 2,
            "question_excerpt": "監視器？",
            "answerer": "警察局吳局長敬田",
            "answer_ordinal": 3,
            "answer_excerpt": "會後提供書面資料",
            "followup_terms": ["會後提供", "書面資料"],
            "followup_snippet": "會後提供書面資料",
            "official_url": "https://yishi.tccc.gov.tw/meeting-records/"
                            "11111111-1111-1111-1111-111111111111"})

    def test_full_answer_scanned_beyond_truncated_excerpt(self):
        row = cli.followups(self.db)[1]
        self.assertEqual(row["followup_terms"], ["送市府研究", "研究辦理"])
        self.assertEqual(row["answer_ordinal"], 5)
        self.assertTrue(row["answer_excerpt"].endswith("…"))
        self.assertNotIn("研究", row["answer_excerpt"])

    def test_filters_by_councilor(self):
        result = cli.followups(self.db, councilor="吳佩芸")
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["date"], "2025-03-10")
        self.assertEqual(result[0]["followup_terms"], ["再向議員報告"])

    def test_filters_by_start(self):
        self.assertEqual(len(cli.followups(self.db, start="2026-01-01")), 2)

    def test_filters_by_end(self):
        self.assertEqual(len(cli.followups(self.db, end="2025-12-31")), 1)

    def test_limit_truncates(self):
        self.assertEqual([row["councilor"] for row in cli.followups(self.db, limit=1)],
                         ["陳淑華"])

    def test_validation(self):
        for kwargs in ({"limit": 0}, {"limit": 501}, {"limit": True},
                       {"councilor": "abc"}, {"start": "2026-02-30"},
                       {"start": "2026-09-01", "end": "2026-08-01"}):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError):
                cli.followups(self.db, **kwargs)

    def test_cli_followups_outputs_json(self):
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
                code = cli.main(["followups", "--db", str(path), "--limit", "1"])
            self.assertEqual(code, 0)
            result = json.loads(output.getvalue())
            self.assertEqual(len(result), 1)
            self.assertEqual(result[0]["councilor"], "陳淑華")


if __name__ == "__main__":
    unittest.main()
