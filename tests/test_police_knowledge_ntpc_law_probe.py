"""Tests for the web.law.ntpc.gov.tw New Taipei City regulations system probe record."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "POLICE_KNOWLEDGE_SOURCES.md"
HEADING = "## 新北市法規查詢系統（web.law.ntpc.gov.tw）探測結果"
LABELS = [
    "- 探測日期：", "- 請求次數：", "- robots.txt：", "- 法規查詢入口網址：",
    "- 警察局主管法規：", "- 授權：", "- 更新頻率：", "- 實際抓取證據：",
    "- 建議下一步：",
]


class NtpcLawProbeTests(unittest.TestCase):
    def section(self):
        lines = DOC.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines[0], "# 警察工作知識來源探測")
        self.assertEqual(lines.count(HEADING), 1)
        start = lines.index(HEADING) + 1
        end = next((i for i in range(start, len(lines))
                    if lines[i].startswith("#")), len(lines))
        section = lines[start:end]
        while section and not section[-1].strip():
            section.pop()
        return section

    def test_probe_format(self):
        section = self.section()
        section_text = "\n".join(section)
        self.assertEqual(len(section), len(LABELS))
        for i, label in enumerate(LABELS):
            self.assertTrue(
                section[i].startswith(label),
                f"line {i} should start with {label!r}: {section[i][:60]}")
        values = {}
        for label in LABELS:
            self.assertEqual(section_text.count(label), 1, label)
            matching = [line for line in section if line.startswith(label)]
            self.assertEqual(len(matching), 1, label)
            values[label] = matching[0][len(label):].strip()
            self.assertTrue(values[label], label)

        self.assertRegex(values[LABELS[0]], r"^\d{4}-\d{2}-\d{2}")
        self.assertGreaterEqual(values[LABELS[0]], "2026-12-16")
        count = re.match(r"^\d+", values[LABELS[1]])
        self.assertIsNotNone(count)
        self.assertGreaterEqual(int(count.group()), 1)
        self.assertLessEqual(int(count.group()), 3)
        self.assertTrue(values[LABELS[2]].startswith(
            ("允許", "禁止", "無 robots.txt", "無法取得")))
        police = values[LABELS[4]]
        self.assertTrue(
            "警察" in police or police.startswith("官方頁面未載明"))
        evidence = values[LABELS[7]]
        self.assertIn("web.law.ntpc.gov.tw/robots.txt", evidence)
        self.assertTrue(
            re.search(r"\b[1-5]\d\d\b", evidence) or "無法連線" in evidence)
        self.assertTrue(values[LABELS[8]].startswith(
            ("接進每日同步", "暫不接入", "需 owner 決定")))
        for line in section:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
