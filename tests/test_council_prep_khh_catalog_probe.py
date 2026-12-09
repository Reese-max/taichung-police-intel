"""Tests that the Kaohsiung BulletinDraft catalog-chain probe is recorded."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "COUNCIL_PREP_SOURCES.md"

HEADING = "### 高雄質詢答復譯文稿目錄探測結果"
PREV_SECTION = "## 二、高雄市議會"
NEXT_SECTION = "## 三、臺北市議會"
LABELS = [
    "- 探測日期：",
    "- 請求次數：",
    "- 總質詢一覽頁 DealData 連結數：",
    "- DealData 頁 BulletinDraft 連結數：",
    "- BulletinDraft 頁取樣網址：",
    "- 譯文稿列數：",
    "- 現有解析器結果：",
    "- 實際連結格式：",
    "- 斷點：",
    "- 建議下一步：",
]
DIGIT_LABELS = [
    "- 總質詢一覽頁 DealData 連結數：",
    "- DealData 頁 BulletinDraft 連結數：",
    "- 譯文稿列數：",
    "- 現有解析器結果：",
]
BREAKPOINT_PREFIXES = ("總質詢一覽頁", "DealData 頁", "BulletinDraft 頁", "無")


def doc_lines():
    return DOC.read_text(encoding="utf-8").splitlines()


class KhhCatalogProbeSectionTests(unittest.TestCase):
    def test_heading_once_between_kaohsiung_and_taipei(self):
        lines = doc_lines()
        self.assertEqual(lines.count(HEADING), 1)
        khh = next(
            i for i, line in enumerate(lines)
            if line.startswith(PREV_SECTION))
        taipei = next(
            i for i, line in enumerate(lines)
            if line.startswith(NEXT_SECTION))
        probe = lines.index(HEADING)
        self.assertLess(khh, probe)
        self.assertLess(probe, taipei)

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

    def test_ten_labels_exactly_once_with_values(self):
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

    def test_count_fields_start_with_digit(self):
        sub = self._subsection_lines()
        for label in DIGIT_LABELS:
            value = self._value(sub, label).strip()
            self.assertRegex(value, r"^\d", label)

    def test_breakpoint_prefix(self):
        sub = self._subsection_lines()
        value = self._value(sub, "- 斷點：").strip()
        self.assertTrue(value.startswith(BREAKPOINT_PREFIXES), value)

    def test_subsection_line_length(self):
        sub = self._subsection_lines()
        for line in sub:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
