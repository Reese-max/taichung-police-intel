"""Tests that the New Taipei police written-reply probe is recorded."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "COUNCIL_PREP_SOURCES.md"

HEADING = "### 新北警察局書面答復探測結果"
PREV_HEADING = "### 新北書面質詢探測結果"
NEXT_SECTION = "## 六、桃園市議會"
LABELS = [
    "- 探測日期：",
    "- 請求次數：",
    "- 檢查附錄頁：",
    "- 下載 PDF 數：",
    "- 含警察局答復的 PDF：",
    "- 警察局承辦標示原文：",
    "- 現有解析器結果：",
    "- 判定：",
    "- 建議下一步：",
]
VERDICT_PREFIXES = ("找到警察局答復", "未找到警察局答復", "其他")


def doc_lines():
    return DOC.read_text(encoding="utf-8").splitlines()


class NtpPoliceProbeSectionTests(unittest.TestCase):
    def test_heading_once_between_written_probe_and_taoyuan(self):
        lines = doc_lines()
        self.assertEqual(lines.count(HEADING), 1)
        prev = lines.index(PREV_HEADING)
        tao = next(
            i for i, line in enumerate(lines)
            if line.startswith(NEXT_SECTION))
        probe = lines.index(HEADING)
        self.assertLess(prev, probe)
        self.assertLess(probe, tao)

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
        self.assertLessEqual(int(match.group(0)), 15)

    def test_pdf_count_range(self):
        sub = self._subsection_lines()
        value = self._value(sub, "- 下載 PDF 數：").strip()
        match = re.match(r"^\d+", value)
        self.assertIsNotNone(match)
        self.assertGreaterEqual(int(match.group(0)), 1)
        self.assertLessEqual(int(match.group(0)), 10)

    def test_verdict_prefix(self):
        sub = self._subsection_lines()
        value = self._value(sub, "- 判定：").strip()
        self.assertTrue(value.startswith(VERDICT_PREFIXES), value)

    def test_subsection_line_length(self):
        sub = self._subsection_lines()
        for line in sub:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
