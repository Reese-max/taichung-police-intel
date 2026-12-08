"""Tests that the Taipei written-interpellation probe results are recorded."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "COUNCIL_PREP_SOURCES.md"

HEADING = "### 臺北書面質詢探測結果"
LABELS = [
    "- 探測日期：",
    "- 請求次數：",
    "- 清單頁是否為伺服器端 HTML：",
    "- 每筆欄位：",
    "- 分頁方式：",
    "- 詳情穩定連結：",
    "- 是否附答復：",
    "- 建議下一步：",
]


def doc_lines():
    return DOC.read_text(encoding="utf-8").splitlines()


class ProbeSectionTests(unittest.TestCase):
    def test_heading_between_taipei_and_tainan(self):
        lines = doc_lines()
        taipei = next(
            i for i, line in enumerate(lines)
            if line.startswith("## 三、臺北市議會"))
        tainan = next(
            i for i, line in enumerate(lines)
            if line.startswith("## 四、臺南市議會"))
        probe = next(
            i for i, line in enumerate(lines) if line == HEADING)
        self.assertLess(taipei, probe)
        self.assertLess(probe, tainan)

    def _subsection_lines(self):
        lines = doc_lines()
        start = lines.index(HEADING)
        end = next(
            (i for i in range(start + 1, len(lines))
             if lines[i].startswith("#")),
            len(lines))
        return lines[start + 1:end]

    def test_eight_labels_exactly_once_with_values(self):
        sub = self._subsection_lines()
        for label in LABELS:
            matching = [line for line in sub if line.startswith(label)]
            self.assertEqual(len(matching), 1, label)
            value = matching[0][len(label):]
            self.assertTrue(value.strip(), label)

    def test_probe_date_format(self):
        sub = self._subsection_lines()
        line = next(l for l in sub if l.startswith("- 探測日期："))
        value = line[len("- 探測日期："):].strip()
        self.assertRegex(value, r"^\d{4}-\d{2}-\d{2}")

    def test_request_count_range(self):
        sub = self._subsection_lines()
        line = next(l for l in sub if l.startswith("- 請求次數："))
        value = line[len("- 請求次數："):].strip()
        match = re.match(r"^\d+", value)
        self.assertIsNotNone(match)
        self.assertGreaterEqual(int(match.group(0)), 0)
        self.assertLessEqual(int(match.group(0)), 10)


if __name__ == "__main__":
    unittest.main()
