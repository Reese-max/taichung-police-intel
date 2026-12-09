"""Tests that the Taoyuan meeting-list older-pages probe is recorded."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "COUNCIL_PREP_SOURCES.md"

HEADING = "### 桃園會議清單較舊分頁探測結果"
PREV_HEADING = "### 桃園會議清單分頁探測結果"
SECTION = "## 六、桃園市議會"
NEXT_SECTION = "## 七、立法院"
LABELS = [
    "- 探測日期：",
    "- 請求次數：",
    "- 掃描分頁：",
    "- 各頁警察局工作報告連結數：",
    "- 各頁市政總質詢連結數：",
    "- 最舊警察局工作報告：",
    "- 最舊市政總質詢：",
    "- 判定：",
    "- 建議下一步：",
]


def doc_lines():
    return DOC.read_text(encoding="utf-8").splitlines()


class TaoOlderPagesProbeSectionTests(unittest.TestCase):
    def test_heading_once_in_expected_position(self):
        lines = doc_lines()
        self.assertEqual(lines.count(HEADING), 1)
        section = next(
            i for i, line in enumerate(lines)
            if line.startswith(SECTION))
        prev = lines.index(PREV_HEADING)
        ly = next(
            i for i, line in enumerate(lines)
            if line.startswith(NEXT_SECTION))
        probe = lines.index(HEADING)
        self.assertLess(section, probe)
        self.assertLess(prev, probe)
        self.assertLess(probe, ly)

    def _subsection_lines(self):
        lines = doc_lines()
        start = lines.index(HEADING)
        end = next(
            (i for i in range(start + 1, len(lines))
             if lines[i].startswith("#")),
            len(lines))
        return lines[start + 1:end]

    def _value(self, label):
        sub = self._subsection_lines()
        matching = [line for line in sub if line.startswith(label)]
        self.assertEqual(len(matching), 1, label)
        return matching[0][len(label):]

    def test_nine_labels_exactly_once_with_values(self):
        for label in LABELS:
            self.assertTrue(self._value(label).strip(), label)

    def test_probe_date_format(self):
        value = self._value("- 探測日期：").strip()
        self.assertRegex(value, r"^\d{4}-\d{2}-\d{2}")

    def test_request_count_range(self):
        value = self._value("- 請求次數：").strip()
        match = re.match(r"^\d+", value)
        self.assertIsNotNone(match)
        self.assertGreaterEqual(int(match.group(0)), 1)
        self.assertLessEqual(int(match.group(0)), 12)

    def test_scanned_pages_value(self):
        value = self._value("- 掃描分頁：").strip()
        self.assertIn("pn=3", value)
        self.assertIn("pn=12", value)

    def test_verdict_value(self):
        value = self._value("- 判定：").strip()
        self.assertTrue(
            value.startswith(("有", "無", "未確認")), value)

    def test_subsection_at_most_20_lines(self):
        lines = doc_lines()
        start = lines.index(HEADING)
        end = next(
            (i for i in range(start + 1, len(lines))
             if lines[i].startswith("#")),
            len(lines))
        self.assertLessEqual(end - start, 20)


if __name__ == "__main__":
    unittest.main()
