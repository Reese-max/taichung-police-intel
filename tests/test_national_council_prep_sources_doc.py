"""Keep the six-city council prep derived sources listed in NATIONAL_DATA_LAYER.md."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs/govintel/NATIONAL_DATA_LAYER.md"
HEADING = "## 六都備詢衍生來源"

EXPECTED = [
    ("N-COUNCIL-TXG-QA", "council_qa"),
    ("N-COUNCIL-TAO-CAT", "council_transcript"),
    ("N-COUNCIL-TAO-QA", "council_qa"),
    ("N-COUNCIL-KHH-CAT", "council_transcript"),
    ("N-COUNCIL-NWT-CAT", "council_written_interpellation"),
    ("N-COUNCIL-NWT-QA", "council_qa"),
    ("N-COUNCIL-TPE-DQ", "council_written_interpellation"),
    ("N-COUNCIL-TPE-QA", "council_qa"),
    ("N-COUNCIL-TNN-QA", "council_qa"),
]


def section_text(text):
    start = text.index(HEADING)
    end = text.find("\n## ", start + len(HEADING))
    return text[start:] if end == -1 else text[start:end]


class TestNationalCouncilPrepSourcesDoc(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.text = DOC.read_text(encoding="utf-8")

    def test_section_present(self):
        self.assertIn(HEADING, self.text.splitlines())

    def test_every_derived_source_listed_with_kind(self):
        lines = section_text(self.text).splitlines()
        for source_id, kind in EXPECTED:
            with self.subTest(source_id=source_id):
                self.assertTrue(
                    any(source_id in line and kind in line for line in lines),
                    f"no single line contains both {source_id} and {kind}",
                )

    def test_kaohsiung_is_catalog_only(self):
        lines = [l for l in section_text(self.text).splitlines()
                 if "N-COUNCIL-KHH-CAT" in l]
        self.assertTrue(lines, "N-COUNCIL-KHH-CAT not found in section")
        self.assertTrue(any("不存全文" in l for l in lines))

    def test_excerpt_limit_stated(self):
        self.assertIn("120", section_text(self.text))


if __name__ == "__main__":
    unittest.main()
