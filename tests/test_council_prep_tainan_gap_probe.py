"""Tests that the Tainan council_qa gap probe is recorded."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "COUNCIL_PREP_SOURCES.md"

HEADING = "### 臺南問答缺口探測結果"
PREV_HEADING = "### 臺南議事錄清單頁探測結果"
NEXT_SECTION = "## 五、新北市議會"
LABELS = [
    "- 探測日期：",
    "- 請求次數：",
    "- 清單頁最新定期會：",
    "- 清單頁較新會期：",
    "- 定期會議事錄最後會議日期：",
    "- 現有解析器最新問答日期：",
    "- 會議紀錄頁：",
    "- 原因判定：",
    "- 建議下一步：",
]
CAUSE_PREFIXES = ("尚未刊登", "解析器漏抓", "清單頁分頁", "其他")


def doc_lines():
    return DOC.read_text(encoding="utf-8").splitlines()


class TainanGapProbeSectionTests(unittest.TestCase):
    def test_heading_once_between_list_probe_and_newtaipei(self):
        lines = doc_lines()
        self.assertEqual(lines.count(HEADING), 1)
        prev = lines.index(PREV_HEADING)
        ntp = next(
            i for i, line in enumerate(lines)
            if line.startswith(NEXT_SECTION))
        probe = lines.index(HEADING)
        self.assertLess(prev, probe)
        self.assertLess(probe, ntp)

    def _subsection_lines(self):
        lines = doc_lines()
        start = lines.index(HEADING)
        end = next(
            (i for i in range(start + 1, len(lines))
             if lines[i].startswith("#")),
            len(lines))
        return lines[start + 1:end]

    def _value(self, sub, label):
        return next(
            line[len(label):] for line in sub if line.startswith(label))

    def test_nine_labels_exactly_once_with_values(self):
        sub = self._subsection_lines()
        for label in LABELS:
            matching = [line for line in sub if line.startswith(label)]
            self.assertEqual(len(matching), 1, label)
            self.assertTrue(matching[0][len(label):].strip(), label)

    def test_probe_date_format(self):
        sub = self._subsection_lines()
        value = self._value(sub, "- 探測日期：").strip()
        self.assertRegex(value, r"^\d{4}-\d{2}-\d{2}")

    def test_request_count_range(self):
        sub = self._subsection_lines()
        value = self._value(sub, "- 請求次數：").strip()
        match = re.match(r"^\d+", value)
        self.assertIsNotNone(match)
        self.assertGreaterEqual(int(match.group(0)), 1)
        self.assertLessEqual(int(match.group(0)), 6)

    def test_meeting_and_parser_dates(self):
        sub = self._subsection_lines()
        for label in ("- 定期會議事錄最後會議日期：",
                      "- 現有解析器最新問答日期："):
            value = self._value(sub, label).strip()
            self.assertRegex(value, r"^(\d{4}-\d{2}-\d{2}|未確認)", label)

    def test_cause_prefix(self):
        sub = self._subsection_lines()
        value = self._value(sub, "- 原因判定：").strip()
        self.assertTrue(value.startswith(CAUSE_PREFIXES), value)

    def test_subsection_line_length(self):
        sub = self._subsection_lines()
        for line in sub:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
