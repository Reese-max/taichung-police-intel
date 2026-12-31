"""Tests that the Taoyuan session-volume (file.aspx?mid=44) probe is recorded."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "COUNCIL_PREP_SOURCES.md"

HEADING = "### 桃園議事錄分冊探測結果"
PREV_HEADING = "### 桃園會議清單較舊分頁探測結果"
NEXT_SECTION = "## 七、立法院"
LABELS = [
    "- 探測日期：",
    "- 請求次數：",
    "- robots.txt：",
    "- 清單頁網址：",
    "- 分冊涵蓋年份：",
    "- 2022年抽查：",
    "- 2023年抽查：",
    "- 發言標示格式：",
    "- 判定：",
    "- 建議下一步：",
]
PREV_LABELS = [
    "- 判定：",
    "- 建議下一步：",
]
YEAR_LABELS = {
    2022: "- 2022年抽查：",
    2023: "- 2023年抽查：",
}
VERDICT_BOTH = "兩年皆有文字版警察局答詢"
VERDICT_2022 = "僅2022年有文字版警察局答詢"
VERDICT_2023 = "僅2023年有文字版警察局答詢"
VERDICT_NONE = "兩年皆無可用警察局答詢"
VERDICTS = (VERDICT_BOTH, VERDICT_2022, VERDICT_2023, VERDICT_NONE)


def doc_lines():
    return DOC.read_text(encoding="utf-8").splitlines()


class TaoVolumeProbeSectionTests(unittest.TestCase):
    def test_heading_once_between_older_pages_probe_and_legislature(self):
        lines = doc_lines()
        self.assertEqual(lines.count(HEADING), 1)
        prev = lines.index(PREV_HEADING)
        leg = next(
            i for i, line in enumerate(lines)
            if line.startswith(NEXT_SECTION))
        probe = lines.index(HEADING)
        self.assertLess(prev, probe)
        self.assertLess(probe, leg)
        prev_body = lines[prev + 1:probe]
        self.assertTrue(
            all(not line.startswith("#") for line in prev_body),
            "heading inserted inside previous subsection")
        for label in PREV_LABELS:
            self.assertTrue(
                any(line.startswith(label) for line in prev_body),
                f"previous subsection lost its {label} line")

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

    def test_label_order(self):
        sub = self._subsection_lines()
        indexes = []
        for label in LABELS:
            indexes.append(next(
                i for i, line in enumerate(sub) if line.startswith(label)))
        self.assertEqual(indexes, sorted(indexes))

    def test_probe_date_format(self):
        sub = self._subsection_lines()
        value = self._value(sub, "- 探測日期：").strip()
        self.assertRegex(value, r"^\d{4}-\d{2}-\d{2}$")

    def test_request_count_range(self):
        sub = self._subsection_lines()
        value = self._value(sub, "- 請求次數：").strip()
        match = re.match(r"^\d+", value)
        self.assertIsNotNone(match)
        self.assertGreaterEqual(int(match.group(0)), 1)
        self.assertLessEqual(int(match.group(0)), 15)

    def test_yearly_lines_well_formed(self):
        sub = self._subsection_lines()
        for year, label in YEAR_LABELS.items():
            line = next(l for l in sub if l.startswith(label))
            value = line[len(label):].strip()
            if value.startswith("清單無此年份"):
                continue
            self.assertIsNotNone(
                re.search(r"https://www\.tycc\.gov\.tw/\S+", line), line[:60])
            self.assertRegex(line, r"\d[\d,]*\s*bytes")
            self.assertRegex(line, r"文字層：(有|無)")
            self.assertTrue(
                "警察局答詢：有" in line or "警察局答詢：無" in line,
                line[:60])

    def _year_has_answers(self, sub, year):
        line = next(l for l in sub if l.startswith(YEAR_LABELS[year]))
        value = line[len(YEAR_LABELS[year]):].strip()
        if value.startswith("清單無此年份"):
            return False
        return "警察局答詢：有" in line

    def test_verdict_prefix_and_consistency(self):
        sub = self._subsection_lines()
        verdict = self._value(sub, "- 判定：").strip()
        self.assertTrue(verdict.startswith(VERDICTS), verdict)
        has_2022 = self._year_has_answers(sub, 2022)
        has_2023 = self._year_has_answers(sub, 2023)
        if verdict.startswith(VERDICT_BOTH):
            self.assertTrue(has_2022 and has_2023)
        elif verdict.startswith(VERDICT_2022):
            self.assertTrue(has_2022)
            self.assertFalse(has_2023)
        elif verdict.startswith(VERDICT_2023):
            self.assertTrue(has_2023)
            self.assertFalse(has_2022)
        else:
            self.assertFalse(has_2022)
            self.assertFalse(has_2023)

    def test_next_step_matches_verdict(self):
        sub = self._subsection_lines()
        verdict = self._value(sub, "- 判定：").strip()
        next_step = self._value(sub, "- 建議下一步：")
        if verdict.startswith(VERDICT_NONE):
            self.assertIn("不再開單", next_step)
        else:
            self.assertTrue(verdict.startswith(VERDICTS[:3]), verdict)
            self.assertIn("https://www.tycc.gov.tw/", next_step)

    def test_subsection_line_length(self):
        sub = self._subsection_lines()
        for line in sub:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
