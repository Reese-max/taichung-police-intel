"""Tests for the cons.judicial.gov.tw open-data declaration and ruling list probe record."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "POLICE_KNOWLEDGE_SOURCES.md"
HEADING = "## 憲法法庭資料開放宣告與裁判列表（cons.judicial.gov.tw）探測結果"
PREV_HEADING = "## 憲法法庭網站（cons.judicial.gov.tw）探測結果"
LABELS = [
    "- 探測日期：", "- 請求次數：", "- robots.txt：", "- 資料開放宣告網址：",
    "- 授權：", "- 裁判列表網址：", "- 條目數：", "- 前三筆條目：",
    "- 條目連結格式：", "- 更新頻率：", "- 實際抓取證據：", "- 建議下一步：",
]


class ConstitutionalCourtListProbeTests(unittest.TestCase):
    def section(self):
        lines = DOC.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines[0], "# 警察工作知識來源探測")
        self.assertEqual(lines.count(HEADING), 1)
        self.assertEqual(lines.count(PREV_HEADING), 1)
        self.assertLess(lines.index(PREV_HEADING), lines.index(HEADING))
        start = lines.index(HEADING) + 1
        end = next((i for i in range(start, len(lines))
                    if lines[i].startswith("#")), len(lines))
        section = lines[start:end]
        while section and not section[-1].strip():
            section.pop()
        return section

    def test_probe_format(self):
        section = self.section()
        self.assertEqual(len(section), len(LABELS), section)
        values = {}
        for line, label in zip(section, LABELS):
            self.assertTrue(line.startswith(label), line[:60])
            values[label] = line[len(label):].strip()
            self.assertTrue(values[label], label)

        date = values["- 探測日期："]
        self.assertRegex(date, r"^\d{4}-\d{2}-\d{2}")
        self.assertGreaterEqual(date[:10], "2026-12-25")
        count = re.match(r"^\d+", values["- 請求次數："])
        self.assertIsNotNone(count)
        self.assertGreaterEqual(int(count.group()), 1)
        self.assertLessEqual(int(count.group()), 3)
        self.assertTrue(values["- robots.txt："].startswith(
            ("允許", "禁止", "無 robots.txt", "無法取得")))
        self.assertTrue(values["- 資料開放宣告網址："].startswith(
            ("https://cons.judicial.gov.tw/", "官方頁面未載明")))
        self.assertTrue(values["- 裁判列表網址："].startswith(
            ("https://cons.judicial.gov.tw/", "官方頁面未載明")))
        entries = values["- 條目數："]
        self.assertTrue(
            re.match(r"^\d+", entries) or entries.startswith("官方頁面未載明"))
        self.assertTrue(values["- 授權："].startswith(
            ("政府資料開放授權條款", "其他：", "官方頁面未載明")))
        evidence = values["- 實際抓取證據："]
        self.assertIn("cons.judicial.gov.tw/robots.txt", evidence)
        self.assertTrue(
            re.search(r"\b[1-5]\d\d\b", evidence) or "無法連線" in evidence)
        self.assertTrue(values["- 建議下一步："].startswith(
            ("接進每日同步", "暫不接入", "需 owner 決定")))
        self.assertIn("官方連結", values["- 建議下一步："])
        for line in section:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
