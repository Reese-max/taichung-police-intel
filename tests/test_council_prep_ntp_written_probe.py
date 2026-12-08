"""Tests that the New Taipei written-interpellation PDF probe is recorded."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "COUNCIL_PREP_SOURCES.md"

HEADING = "### 新北書面質詢探測結果"
SECTION = "## 五、新北市議會"
NEXT_SECTION = "## 六、桃園市議會"
LABELS = [
    "- 探測日期：",
    "- 請求次數：",
    "- 檔案名稱與大小：",
    "- 是否有文字層：",
    "- 是否含警察局質詢：",
    "- 是否附答復：",
    "- 質詢與答復標示格式：",
    "- 抽樣頁碼：",
    "- 建議下一步：",
]


def doc_lines():
    return DOC.read_text(encoding="utf-8").splitlines()


class NtpWrittenProbeSectionTests(unittest.TestCase):
    def test_heading_once_between_ntp_and_taoyuan(self):
        lines = doc_lines()
        self.assertEqual(lines.count(HEADING), 1)
        section = next(
            i for i, line in enumerate(lines)
            if line.startswith(SECTION))
        taoyuan = next(
            i for i, line in enumerate(lines)
            if line.startswith(NEXT_SECTION))
        probe = lines.index(HEADING)
        self.assertLess(section, probe)
        self.assertLess(probe, taoyuan)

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
        self.assertGreaterEqual(int(match.group(0)), 0)
        self.assertLessEqual(int(match.group(0)), 10)

    def test_text_layer_verdict(self):
        value = self._value("- 是否有文字層：").strip()
        self.assertTrue(
            value.startswith(("是", "否", "未確認")), value)

    def test_police_verdict(self):
        value = self._value("- 是否含警察局質詢：").strip()
        self.assertTrue(
            value.startswith(("是", "否", "未確認")), value)

    def test_reply_verdict(self):
        value = self._value("- 是否附答復：").strip()
        self.assertTrue(
            value.startswith(("是", "否", "未確認")), value)

    def test_label_format_length(self):
        value = self._value("- 質詢與答復標示格式：").strip()
        self.assertLessEqual(len(value), 30)


if __name__ == "__main__":
    unittest.main()
