import importlib.util
from pathlib import Path
import sqlite3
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
    ("11111111-1111-1111-1111-111111111111", 0, "陳議員淑華", "監視器？"),
    ("11111111-1111-1111-1111-111111111111", 1, "警察局吳局長敬田", "會後提供書面資料"),
    ("11111111-1111-1111-1111-111111111111", 2, "林議員碧秀", "路燈？"),
    ("11111111-1111-1111-1111-111111111111", 3, "警察局吳局長敬田", "甲" * 150),
    ("11111111-1111-1111-1111-111111111111", 4, "警察局交通警察大隊長", "本案送市府研究辦理"),
]


def seed(db):
    db.executemany("INSERT INTO meetings VALUES (?,?,?,?,?,?,?,?,?)", MEETINGS)
    db.executemany("INSERT INTO paragraphs VALUES (?,?,?,?)", PARAGRAPHS)


class FollowupSnippetTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript(cli.SCHEMA)
        self.addCleanup(self.db.close)
        seed(self.db)

    def test_short_answer_snippet_is_full_text(self):
        rows = cli.followups(self.db)
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["councilor"], "陳淑華")
        self.assertEqual(rows[0]["followup_snippet"], "會後提供書面資料")

    def test_snippet_centres_on_late_commitment_phrase(self):
        row = cli.followups(self.db)[1]
        self.assertEqual(row["councilor"], "林碧秀")
        snippet = row["followup_snippet"]
        self.assertTrue(snippet.startswith("…"))
        self.assertTrue(snippet.endswith("本案送市府研究辦理"))
        self.assertIn("送市府研究", snippet)
        self.assertLessEqual(len(snippet), 120)
        self.assertNotIn("送市府研究", row["answer_excerpt"])

    def test_every_row_has_non_empty_snippet(self):
        for row in cli.followups(self.db):
            self.assertIn("followup_snippet", row)
            self.assertIsInstance(row["followup_snippet"], str)
            self.assertTrue(row["followup_snippet"])


if __name__ == "__main__":
    unittest.main()
