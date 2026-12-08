import json
from pathlib import Path
import unittest

from national.adapters.txg_qa import qa_source
from national.loader import QA_EXCERPT_LIMIT, normalize
from national.txg_qa import exchange_records

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = json.loads((ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))
TXG = next(row for row in REGISTRY["sources"] if row["national_source_id"] == "N-COUNCIL-TXG")
SOURCE = qa_source(TXG)
BASE = exchange_records(
    {"proceedings_id": "0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f",
     "date": "2026-05-20",
     "session_display": "第4屆第7次定期會",
     "meeting_type": "業務質詢"},
    [{"councilor": "王明哲", "question_ordinal": 3,
      "question_excerpt": "監視器何時補齊？", "answerer": "警察局吳局長敬田",
      "answer_ordinal": 4, "answer_excerpt": "年底前完成。"}])[0]


class CouncilQaExcerptLimitTests(unittest.TestCase):
    def test_base_record_normalizes_as_council_qa(self):
        self.assertEqual(normalize(SOURCE, BASE)["kind"], "council_qa")

    def test_outcome_limit(self):
        normalize(SOURCE, {**BASE, "outcome": "答" * 120})
        with self.assertRaises(ValueError) as caught:
            normalize(SOURCE, {**BASE, "outcome": "答" * 121})
        self.assertIn("120", str(caught.exception))

    def test_title_excerpt_after_prefix(self):
        normalize(SOURCE, {**BASE, "title": "王明哲議員問警察局：" + "問" * 120})
        with self.assertRaises(ValueError) as caught:
            normalize(SOURCE, {**BASE, "title": "王明哲議員問警察局：" + "問" * 121})
        self.assertIn("120", str(caught.exception))

    def test_title_without_prefix(self):
        with self.assertRaises(ValueError):
            normalize(SOURCE, {**BASE, "title": "問" * 121})
        normalize(SOURCE, {**BASE, "title": "問" * 120})

    def test_none_outcome_allowed(self):
        normalize(SOURCE, {**BASE, "outcome": None})

    def test_limit_constant_is_120(self):
        self.assertEqual(QA_EXCERPT_LIMIT, 120)

    def test_other_kinds_unaffected(self):
        normalize(SOURCE, {**BASE, "kind": "council_transcript",
                           "title": "問" * 300, "outcome": "答" * 300})


if __name__ == "__main__":
    unittest.main()
