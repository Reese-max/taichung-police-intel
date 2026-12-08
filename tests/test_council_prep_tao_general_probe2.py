"""Tests that the second Taoyuan general-interpellation PDF probe is recorded."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "COUNCIL_PREP_SOURCES.md"

HEADING = "### 桃園市政總質詢第二場探測結果"
PREV_HEADING = "### 桃園市政總質詢探測結果"
SECTION = "## 六、桃園市議會"
NEXT_SECTION = "## 七、立法院"
LABELS = [
    "- 探測日期：",
    "- 請求次數：",
    "- 檔案名稱與網址：",
    "- 檔案大小：",
    "- 是否有文字層：",
    "- 是否含警察局答復：",
    "- 答復人標示格式：",
    "- 現有解析器結果：",
    "- 會議日期標示：",
    "- 抽樣頁碼：",
    "- 建議下一步：",
]


def doc_lines():
    return DOC.read_text(encoding="utf-8").splitlines()


class TaoGeneralProbe2SectionTests(unittest.TestCase):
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

    def test_eleven_labels_exactly_once_with_values(self):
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
        self.assertLessEqual(int(match.group(0)), 5)

    def test_file_name_value(self):
        value = self._value("- 檔案名稱與網址：").strip()
        self.assertIn("市政總質詢", value)
        self.assertNotIn("第38次會議", value)

    def test_text_layer_verdict(self):
        value = self._value("- 是否有文字層：").strip()
        self.assertTrue(
            value.startswith(("是", "否", "未確認")), value)

    def test_police_verdict(self):
        value = self._value("- 是否含警察局答復：").strip()
        self.assertTrue(
            value.startswith(("是", "否", "未確認")), value)

    def test_answerer_format_length(self):
        value = self._value("- 答復人標示格式：").strip()
        self.assertLessEqual(len(value), 30)

    def test_date_format_length(self):
        value = self._value("- 會議日期標示：").strip()
        self.assertLessEqual(len(value), 40)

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
