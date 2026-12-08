"""Tests that the Taipei docReply-page probe is recorded."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "COUNCIL_PREP_SOURCES.md"

HEADING = "### 臺北書面質詢答復頁探測結果"
PREV_HEADING = "### 臺北書面質詢探測結果"
NEXT_SECTION = "## 四、臺南市議會"
LABELS = [
    "- 探測日期：",
    "- 請求次數：",
    "- 答復頁網址：",
    "- 書面質詢稿編號：",
    "- 答復正文位置：",
    "- 是否含答復正文：",
    "- 答復機關標示：",
    "- 答復日期標示：",
    "- 正文字數：",
    "- 建議下一步：",
]


def doc_lines():
    return DOC.read_text(encoding="utf-8").splitlines()


class TaipeiReplyProbeSectionTests(unittest.TestCase):
    def test_heading_once_in_expected_position(self):
        lines = doc_lines()
        self.assertEqual(lines.count(HEADING), 1)
        prev = lines.index(PREV_HEADING)
        tainan = next(
            i for i, line in enumerate(lines)
            if line.startswith(NEXT_SECTION))
        probe = lines.index(HEADING)
        self.assertLess(prev, probe)
        self.assertLess(probe, tainan)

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

    def test_ten_labels_exactly_once_with_values(self):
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
        self.assertLessEqual(int(match.group(0)), 6)

    def test_request_breakdown_matches_probe_sequence(self):
        value = self._value("- 請求次數：").strip()
        head = re.match(r"^(\d+)（(.*)）$", value)
        self.assertIsNotNone(head, value)
        total = int(head.group(1))
        parts = re.findall(r"([^、×]+)×(\d+)", head.group(2))
        self.assertTrue(parts, value)
        counts = {name.strip(): int(n) for name, n in parts}
        self.assertEqual(
            set(counts), {"清單頁", "doc_viewer 頁", "docReply 頁"})
        self.assertEqual(counts["清單頁"], 1)
        self.assertGreaterEqual(counts["doc_viewer 頁"], 1)
        self.assertLessEqual(counts["doc_viewer 頁"], 4)
        self.assertEqual(counts["docReply 頁"], 1)
        self.assertEqual(sum(counts.values()), total)

    def test_reply_url_value(self):
        value = self._value("- 答復頁網址：").strip()
        self.assertIn("docReply.html?rid=", value)

    def test_reply_body_verdict(self):
        value = self._value("- 是否含答復正文：").strip()
        self.assertTrue(
            value.startswith(("是", "否", "未確認")), value)

    def test_body_location_length(self):
        value = self._value("- 答復正文位置：").strip()
        self.assertLessEqual(len(value), 60)

    def test_agency_label_length(self):
        value = self._value("- 答復機關標示：").strip()
        self.assertLessEqual(len(value), 30)

    def test_reply_date_label_length(self):
        value = self._value("- 答復日期標示：").strip()
        self.assertLessEqual(len(value), 40)

    def test_body_char_count(self):
        value = self._value("- 正文字數：").strip()
        self.assertIsNotNone(re.match(r"^\d+", value))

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
