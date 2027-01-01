"""Tests that the Taipei oral-interpellation transcript probe is recorded."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "COUNCIL_PREP_SOURCES.md"

HEADING = "### 臺北口頭質詢速記錄探測結果"
PREV_HEADING = "### 臺北書面質詢答復頁探測結果"
NEXT_SECTION = "## 四、臺南市議會"
LEAD_LABELS = [
    "- 探測日期：",
    "- 請求次數：",
    "- robots.txt：",
    "- 清單頁網址：",
    "- 檢查會期：",
]
TAIL_LABELS = [
    "- 發言標示格式：",
    "- 日期標示格式：",
    "- 授權：",
    "- 判定：",
    "- 建議下一步：",
]
VERDICT_YES = "臺北有文字版口頭警察局答詢"
VERDICT_NO = "臺北沒有文字版口頭警察局答詢"
RECORD_LINE_RE = re.compile(r"^- 抽查紀錄(\d+)：")
TCC_URL_RE = re.compile(r"https://[A-Za-z0-9.-]*tcc\.gov\.tw/\S+")
RECORD_DATE_RE = re.compile(r"(20\d{2})-\d{2}-\d{2}")
POLICE_TURN_RE = re.compile(r"警察發言：(\d+)\s*段")
SESSION_RE = re.compile(r"第\d+屆第\d+次定期大會")


def doc_lines():
    return DOC.read_text(encoding="utf-8").splitlines()


class TaipeiOralProbeSectionTests(unittest.TestCase):
    def test_heading_once_between_reply_probe_and_tainan(self):
        lines = doc_lines()
        self.assertEqual(lines.count(HEADING), 1)
        prev = lines.index(PREV_HEADING)
        tnn = next(
            i for i, line in enumerate(lines)
            if line.startswith(NEXT_SECTION))
        probe = lines.index(HEADING)
        self.assertLess(prev, probe)
        self.assertLess(probe, tnn)
        prev_body = lines[prev + 1:probe]
        self.assertTrue(
            all(not line.startswith("#") for line in prev_body),
            "heading inserted inside previous subsection")
        self.assertTrue(
            any(line.startswith("- 建議下一步：") for line in prev_body),
            "previous subsection lost its own next-step bullet")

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
        ordered = (positions[:len(LEAD_LABELS)]
                   + [i for i, line in enumerate(sub)
                      if RECORD_LINE_RE.match(line)]
                   + positions[len(LEAD_LABELS):])
        self.assertEqual(ordered, sorted(ordered),
                         "labels out of order")
        for _, line in self._record_lines(sub):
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
        self.assertGreaterEqual(len(records), 3)
        self.assertLessEqual(len(records), 6)
        self.assertEqual([n for n, _ in records],
                         list(range(1, len(records) + 1)))
        urls = []
        for n, line in records:
            self.assertIsNotNone(RECORD_DATE_RE.search(line), line[:60])
            url_match = TCC_URL_RE.search(line)
            self.assertIsNotNone(url_match, line[:60])
            urls.append(url_match.group(0))
            self.assertRegex(line, r"\d[\d,]*\s+bytes")
            self.assertTrue(
                "文字層：有" in line or "文字層：無" in line, line[:60])
            self.assertTrue(
                "警察局答詢：有" in line or "警察局答詢：無" in line,
                line[:60])
            self.assertIsNotNone(POLICE_TURN_RE.search(line), line[:60])
        self.assertEqual(len(urls), len(set(urls)))

    def test_police_flag_matches_turn_count(self):
        sub = self._subsection_lines()
        for n, line in self._record_lines(sub):
            count = int(POLICE_TURN_RE.search(line).group(1))
            if "警察局答詢：有" in line:
                self.assertGreaterEqual(count, 1, line[:60])
            else:
                self.assertEqual(count, 0, line[:60])

    def test_year_and_session_coverage(self):
        sub = self._subsection_lines()
        years = {
            int(RECORD_DATE_RE.search(line).group(1))
            for _, line in self._record_lines(sub)}
        self.assertTrue(
            any(y in (2023, 2024) for y in years), years)
        self.assertTrue(
            any(y in (2025, 2026) for y in years), years)
        sessions = set(SESSION_RE.findall(
            self._value(sub, "- 檢查會期：")))
        self.assertGreaterEqual(len(sessions), 2, sessions)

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
        _, verdict, has_yes_record = self._verdict_state()
        if not verdict.startswith(VERDICT_YES):
            return
        sub = self._subsection_lines()
        next_step = self._value(sub, "- 建議下一步：")
        self.assertIn("https://", next_step)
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
