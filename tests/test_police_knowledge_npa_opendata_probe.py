"""Tests for the NPA open-data declaration and OPEN DATA list probe record."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "POLICE_KNOWLEDGE_SOURCES.md"
HEADING = "## 警政署資料開放宣告與 OPEN DATA 清單探測結果"
STATS_HEADING = "## 警政統計（內政部警政署）探測結果"
LABELS = [
    "- 探測日期：", "- 請求次數：", "- robots.txt：", "- 資料開放宣告網址：",
    "- 授權：", "- OPEN DATA 清單網址：", "- 資料集範例：", "- 更新頻率：",
    "- 實際抓取證據：", "- 建議下一步：",
]


class NpaOpenDataProbeTests(unittest.TestCase):
    def section(self):
        lines = DOC.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines[0], "# 警察工作知識來源探測")
        self.assertEqual(lines.count(HEADING), 1)
        self.assertEqual(lines.count(STATS_HEADING), 1)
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
        self.assertLessEqual(int(count.group()), 4)
        self.assertTrue(values[LABELS[2]].startswith(("允許", "禁止", "無 robots.txt")))
        self.assertIn("npa.gov.tw/ch/app/artwebsite/view", values[LABELS[3]])
        self.assertIn("npa.gov.tw/ch/app/data/list", values[LABELS[5]])
        self.assertIn("app/artwebsite/view", values[LABELS[8]])
        self.assertIn("app/data/list", values[LABELS[8]])
        self.assertTrue(values[LABELS[9]].startswith(
            ("接進每日同步", "暫不接入", "需 owner 決定")))
        for line in section:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
