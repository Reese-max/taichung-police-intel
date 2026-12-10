"""Tests for the NPA main website regulations section probe record."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "POLICE_KNOWLEDGE_SOURCES.md"
HEADING = "## 警政署全球資訊網法規專區探測結果"
LAW_HEADING = "## 警政署警察法規查詢系統探測結果"
OPENDATA_HEADING = "## 警政署資料開放宣告與 OPEN DATA 清單探測結果"
LABELS = [
    "- 探測日期：", "- 請求次數：", "- robots.txt：", "- 法規頁網址：",
    "- 函釋或規定列表：", "- 授權：", "- 更新頻率：", "- 實際抓取證據：",
    "- 建議下一步：",
]


class NpaRulesProbeTests(unittest.TestCase):
    def section(self):
        lines = DOC.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines[0], "# 警察工作知識來源探測")
        self.assertEqual(lines.count(HEADING), 1)
        self.assertEqual(lines.count(LAW_HEADING), 1)
        self.assertEqual(lines.count(OPENDATA_HEADING), 1)
        start = lines.index(HEADING) + 1
        end = next((i for i in range(start, len(lines))
                    if lines[i].startswith("#")), len(lines))
        return lines[start:end]

    def test_probe_format(self):
        section = self.section()
        values = {}
        for label in LABELS:
            matching = [line for line in section if line.startswith(label)]
            self.assertEqual(len(matching), 1, label)
            values[label] = matching[0][len(label):].strip()
            self.assertTrue(values[label], label)

        self.assertRegex(values[LABELS[0]], r"^\d{4}-\d{2}-\d{2}")
        count = re.match(r"^\d+", values[LABELS[1]])
        self.assertIsNotNone(count)
        self.assertGreaterEqual(int(count.group()), 1)
        self.assertLessEqual(int(count.group()), 3)
        self.assertTrue(values[LABELS[2]].startswith(("允許", "禁止", "無 robots.txt")))
        self.assertTrue(values[LABELS[3]].startswith(
            ("https://www.npa.gov.tw/", "官方頁面未載明")))
        self.assertIn("npa.gov.tw/robots.txt", values[LABELS[7]])
        self.assertTrue(values[LABELS[8]].startswith(
            ("接進每日同步", "暫不接入", "需 owner 決定")))
        for line in section:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
