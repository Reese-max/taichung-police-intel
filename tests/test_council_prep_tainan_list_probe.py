"""Tests that the Tainan proceedings download-list probe is recorded."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "COUNCIL_PREP_SOURCES.md"

HEADING = "### 臺南議事錄清單頁探測結果"
PREV_HEADING = "### 臺南定期會議事錄探測結果"
NEXT_SECTION = "## 五、新北市議會"
LABELS = [
    "- 探測日期：",
    "- 請求次數：",
    "- 清單頁網址：",
    "- 每列欄位與 HTML 結構：",
    "- 檔案連結格式：",
    "- 定期會筆數與最新一筆：",
    "- 會議日期標示格式：",
    "- 建議下一步：",
]


def doc_lines():
    return DOC.read_text(encoding="utf-8").splitlines()


class ListProbeSectionTests(unittest.TestCase):
    def test_heading_once_between_regular_probe_and_new_taipei(self):
        lines = doc_lines()
        self.assertEqual(lines.count(HEADING), 1)
        prev = lines.index(PREV_HEADING)
        new_taipei = next(
            i for i, line in enumerate(lines)
            if line.startswith(NEXT_SECTION))
        probe = lines.index(HEADING)
        self.assertLess(prev, probe)
        self.assertLess(probe, new_taipei)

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
        self.assertGreaterEqual(int(match.group(0)), 1)
        self.assertLessEqual(int(match.group(0)), 10)

    def test_list_page_url(self):
        sub = self._subsection_lines()
        line = next(l for l in sub if l.startswith("- 清單頁網址："))
        value = line[len("- 清單頁網址："):].strip()
        self.assertIn("https://www.tncc.gov.tw/download.asp", value)

    def test_meeting_date_format_verdict(self):
        sub = self._subsection_lines()
        line = next(l for l in sub if l.startswith("- 會議日期標示格式："))
        value = line[len("- 會議日期標示格式："):].strip()
        self.assertTrue(
            value.startswith(("是", "否", "未確認")), value)
        self.assertLessEqual(len(value), 40)


if __name__ == "__main__":
    unittest.main()
