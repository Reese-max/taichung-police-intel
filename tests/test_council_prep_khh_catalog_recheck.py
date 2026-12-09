"""Tests that the post-fix Kaohsiung catalog-chain re-probe is recorded."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "COUNCIL_PREP_SOURCES.md"

HEADING = "### 高雄目錄修正後複測結果"
PREV_HEADING = "### 高雄質詢答復譯文稿目錄探測結果"
NEXT_SECTION = "## 三、臺北市議會"
LABELS = [
    "- 探測日期：",
    "- 請求次數：",
    "- 總質詢一覽頁 DealData 連結數：",
    "- 不重複議員數：",
    "- 前 80 筆涵蓋議員數：",
    "- 同一議員 DealData 頁比對：",
    "- BulletinDraft 頁取樣網址：",
    "- 現有解析器結果：",
    "- 建議下一步：",
]
DIGIT_LABELS = [
    "- 總質詢一覽頁 DealData 連結數：",
    "- 不重複議員數：",
    "- 前 80 筆涵蓋議員數：",
    "- 現有解析器結果：",
]


def doc_lines():
    return DOC.read_text(encoding="utf-8").splitlines()


class KhhCatalogRecheckSectionTests(unittest.TestCase):
    def test_heading_once_after_probe_before_taipei(self):
        lines = doc_lines()
        self.assertEqual(lines.count(HEADING), 1)
        prev = lines.index(PREV_HEADING)
        taipei = next(
            i for i, line in enumerate(lines)
            if line.startswith(NEXT_SECTION))
        recheck = lines.index(HEADING)
        self.assertLess(prev, recheck)
        self.assertLess(recheck, taipei)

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

    def test_count_fields_start_with_digit(self):
        sub = self._subsection_lines()
        for label in DIGIT_LABELS:
            value = self._value(sub, label).strip()
            self.assertRegex(value, r"^\d", label)

    def test_same_council_prefix(self):
        sub = self._subsection_lines()
        value = self._value(sub, "- 同一議員 DealData 頁比對：").strip()
        self.assertTrue(
            value.startswith(("是", "否", "不適用")), value)

    def test_same_council_two_counts(self):
        sub = self._subsection_lines()
        value = self._value(sub, "- 同一議員 DealData 頁比對：").strip()
        rest = re.sub(r"^(是|否|不適用)", "", value, count=1)
        tokens = re.findall(r"\d+\s*筆|不適用", rest)
        self.assertGreaterEqual(len(tokens), 2, value)

    def test_sample_url(self):
        sub = self._subsection_lines()
        value = self._value(sub, "- BulletinDraft 頁取樣網址：").strip()
        self.assertTrue(
            value.lower().startswith(
                "https://cissearch.kcc.gov.tw/system/bulletindraft/"),
            value)

    def test_no_pdf_and_line_length(self):
        sub = self._subsection_lines()
        for line in sub:
            self.assertNotIn("FileDownload.ashx", line)
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
