"""Tests that the New Taipei meeting-record text-layer probe is recorded."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "COUNCIL_PREP_SOURCES.md"

HEADING = "### 新北會議紀錄文字版探測結果"
PREV_HEADING = "### 新北警察局書面答復探測結果"
NEXT_SECTION = "## 六、桃園市議會"
LABELS = [
    "- 探測日期：",
    "- 請求次數：",
    "- 檢查會期：",
    "- 紀錄連結格式：",
    "- 發言標示格式：",
    "- 警察局答詢：",
    "- 授權與robots：",
    "- 判定：",
    "- 建議下一步：",
]
VERDICT_YES = "有文字版警察局答詢"
VERDICT_NO = "沒有文字版警察局答詢"
RECORD_LINE_RE = re.compile(r"^- 抽查紀錄(\d+)：")
PREV_LABELS = [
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


def doc_lines():
    return DOC.read_text(encoding="utf-8").splitlines()


class NtpExamRecordProbeSectionTests(unittest.TestCase):
    def test_heading_once_between_police_probe_and_taoyuan(self):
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
        for label in PREV_LABELS:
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
        pairs = [
            (int(m.group(1)), line)
            for line in sub
            if (m := RECORD_LINE_RE.match(line))
        ]
        return pairs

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
        self.assertLessEqual(int(match.group(0)), 20)

    def test_two_distinct_sessions(self):
        sub = self._subsection_lines()
        value = self._value(sub, "- 檢查會期：")
        sessions = set(re.findall(r"第4屆第\d+次定期會", value))
        self.assertGreaterEqual(len(sessions), 2)

    def test_record_lines_well_formed(self):
        sub = self._subsection_lines()
        records = self._record_lines(sub)
        self.assertGreaterEqual(len(records), 4)
        self.assertLessEqual(len(records), 10)
        self.assertEqual([n for n, _ in records],
                         list(range(1, len(records) + 1)))
        urls = []
        for n, line in records:
            url_match = re.search(r"https://ntpbook\.ntp\.gov\.tw/\S+", line)
            self.assertIsNotNone(url_match, line[:60])
            urls.append(url_match.group(0))
            self.assertRegex(line, r"\d[\d,]*\s+bytes")
            self.assertTrue(
                "文字層：有" in line or "文字層：無" in line, line[:60])
            self.assertTrue(
                "警察局答詢：有" in line or "警察局答詢：無" in line,
                line[:60])
        self.assertEqual(len(urls), len(set(urls)))

    def _verdict_state(self):
        sub = self._subsection_lines()
        verdict = self._value(sub, "- 判定：").strip()
        qa_value = self._value(sub, "- 警察局答詢：").strip()
        qa_match = re.match(r"^\d+", qa_value)
        self.assertIsNotNone(qa_match)
        qa_count = int(qa_match.group(0))
        has_yes_record = any(
            "文字層：有" in line and "警察局答詢：有" in line
            for _, line in self._record_lines(sub))
        return verdict, qa_count, has_yes_record

    def test_verdict_prefix_and_consistency(self):
        verdict, qa_count, has_yes_record = self._verdict_state()
        self.assertTrue(
            verdict.startswith((VERDICT_YES, VERDICT_NO)), verdict)
        if verdict.startswith(VERDICT_YES):
            self.assertTrue(has_yes_record)
            self.assertGreaterEqual(qa_count, 1)
        else:
            self.assertFalse(has_yes_record)
            self.assertEqual(qa_count, 0)

    def test_verdict_consistency_reverse(self):
        verdict, qa_count, has_yes_record = self._verdict_state()
        if has_yes_record and qa_count >= 1:
            self.assertTrue(verdict.startswith(VERDICT_YES), verdict)
        else:
            self.assertTrue(verdict.startswith(VERDICT_NO), verdict)

    def test_next_step_matches_verdict(self):
        sub = self._subsection_lines()
        verdict = self._value(sub, "- 判定：").strip()
        next_step = self._value(sub, "- 建議下一步：")
        if verdict.startswith(VERDICT_NO):
            self.assertIn("不再開單", next_step)
        else:
            self.assertTrue(verdict.startswith(VERDICT_YES), verdict)
            self.assertIn("https://ntpbook.ntp.gov.tw/", next_step)

    def test_subsection_line_length(self):
        sub = self._subsection_lines()
        for line in sub:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
