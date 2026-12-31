"""Tests that the New Taipei 2nd-term meeting-record probe is recorded."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "COUNCIL_PREP_SOURCES.md"

HEADING = "### 新北第2屆會議紀錄探測結果"
PREV_HEADING = "### 新北會議紀錄文字版探測結果"
NEXT_SECTION = "## 六、桃園市議會"
LEAD_LABELS = [
    "- 探測日期：",
    "- 請求次數：",
    "- robots.txt：",
    "- 會期清單網址：",
    "- 檢查會期：",
]
TAIL_LABELS = [
    "- 發言標示格式：",
    "- 局長證明：",
    "- 解析器產出：",
    "- 判定：",
    "- 建議下一步：",
]
VERDICT_YES = "第2屆有文字版警察局答詢"
VERDICT_NO = "第2屆沒有文字版警察局答詢"
RECORD_LINE_RE = re.compile(r"^- 抽查紀錄(\d+)：")
VIEW_RECORD_RE = re.compile(
    r"https://ntpbook\.ntp\.gov\.tw/Home/BookAgenda/ViewRecord\?\S+")
PARSER_COUNT_RE = re.compile(r"解析器：(\d+) 筆")


def doc_lines():
    return DOC.read_text(encoding="utf-8").splitlines()


class NtpSecondTermProbeSectionTests(unittest.TestCase):
    def test_heading_once_between_text_probe_and_taoyuan(self):
        lines = doc_lines()
        self.assertEqual(lines.count(HEADING), 1)
        prev = lines.index(PREV_HEADING)
        tao = next(
            i for i, line in enumerate(lines)
            if line.startswith(NEXT_SECTION))
        probe = lines.index(HEADING)
        self.assertLess(prev, probe)
        self.assertLess(probe, tao)
        prev_body = lines[prev + 1:probe]
        self.assertTrue(
            all(not line.startswith("#") for line in prev_body),
            "heading inserted inside previous subsection")
        for label in ("- 判定：", "- 建議下一步："):
            self.assertTrue(
                any(line.startswith(label) for line in prev_body),
                f"previous subsection content after heading: {label}")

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

    def _record_lines(self, sub):
        return [
            (int(m.group(1)), line)
            for line in sub
            if (m := RECORD_LINE_RE.match(line))
        ]

    def test_labels_exactly_once_in_order_with_values(self):
        sub = self._subsection_lines()
        labels = LEAD_LABELS + TAIL_LABELS
        positions = []
        for label in labels:
            matching = [i for i, line in enumerate(sub)
                        if line.startswith(label)]
            self.assertEqual(len(matching), 1, label)
            self.assertTrue(sub[matching[0]][len(label):].strip(), label)
            positions.append(matching[0])
        records = self._record_lines(sub)
        ordered = (positions[:len(LEAD_LABELS)]
                   + [i for i, line in enumerate(sub)
                      if RECORD_LINE_RE.match(line)]
                   + positions[len(LEAD_LABELS):])
        self.assertEqual(ordered, sorted(ordered),
                         "labels out of order")
        for _, line in records:
            pos = sub.index(line)
            self.assertGreater(pos, positions[len(LEAD_LABELS) - 1])
            self.assertLess(pos, positions[len(LEAD_LABELS)])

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
        self.assertLessEqual(int(match.group(0)), 20)

    def test_record_lines_well_formed(self):
        sub = self._subsection_lines()
        records = self._record_lines(sub)
        self.assertEqual([n for n, _ in records],
                         list(range(1, len(records) + 1)))
        urls = []
        for n, line in records:
            url_match = VIEW_RECORD_RE.search(line)
            self.assertIsNotNone(url_match, line[:60])
            urls.append(url_match.group(0))
            self.assertRegex(line, r"\d[\d,]*\s+bytes")
            self.assertTrue(
                "文字層：有" in line or "文字層：無" in line, line[:60])
            self.assertTrue(
                "警察局答詢：有" in line or "警察局答詢：無" in line,
                line[:60])
            self.assertIsNotNone(PARSER_COUNT_RE.search(line), line[:60])
        self.assertEqual(len(urls), len(set(urls)))

    def test_parser_total_equals_record_sum(self):
        sub = self._subsection_lines()
        value = self._value(sub, "- 解析器產出：").strip()
        match = re.match(r"^\d+", value)
        self.assertIsNotNone(match)
        total = int(match.group(0))
        record_sum = sum(
            int(PARSER_COUNT_RE.search(line).group(1))
            for _, line in self._record_lines(sub))
        self.assertEqual(total, record_sum)

    def _verdict_state(self):
        sub = self._subsection_lines()
        verdict = self._value(sub, "- 判定：").strip()
        has_yes_record = any(
            "文字層：有" in line and "警察局答詢：有" in line
            for _, line in self._record_lines(sub))
        return sub, verdict, has_yes_record

    def test_verdict_prefix_and_consistency(self):
        _, verdict, has_yes_record = self._verdict_state()
        self.assertTrue(
            verdict.startswith((VERDICT_YES, VERDICT_NO)), verdict)
        self.assertEqual(verdict.startswith(VERDICT_YES), has_yes_record)

    def test_verdict_consistency_reverse(self):
        _, verdict, has_yes_record = self._verdict_state()
        self.assertEqual(has_yes_record, verdict.startswith(VERDICT_YES),
                         verdict)

    def test_positive_verdict_requirements(self):
        sub, verdict, _ = self._verdict_state()
        if not verdict.startswith(VERDICT_YES):
            return
        records = self._record_lines(sub)
        self.assertGreaterEqual(len(records), 4)
        sessions = set(re.findall(
            r"第2屆第\d+次定期會",
            self._value(sub, "- 檢查會期：")))
        self.assertGreaterEqual(len(sessions), 2)
        next_step = self._value(sub, "- 建議下一步：")
        self.assertIn("https://ntpbook.ntp.gov.tw/", next_step)
        self.assertIn("預計", next_step)

    def test_negative_verdict_next_step(self):
        _, verdict, _ = self._verdict_state()
        if not verdict.startswith(VERDICT_NO):
            return
        sub = self._subsection_lines()
        self.assertIn("不再開單", self._value(sub, "- 建議下一步："))

    def test_subsection_line_length(self):
        sub = self._subsection_lines()
        for line in sub:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
