"""Tests for the NPA police regulations source probe record."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "POLICE_KNOWLEDGE_SOURCES.md"
HEADING = "## 警政署警察法規查詢系統探測結果"
LAW_HEADING = "## 全國法規資料庫（法務部）探測結果"
LABELS = [
    "- 探測日期：", "- 請求次數：", "- robots.txt：", "- 首頁網址：",
    "- 函釋查詢網址：", "- 授權：", "- 更新頻率：", "- 實際抓取證據：",
    "- 建議下一步：",
]


class NpaLawProbeTests(unittest.TestCase):
    def lines(self):
        return DOC.read_text(encoding="utf-8").splitlines()

    def section(self):
        lines = self.lines()
        self.assertEqual(lines[0], "# 警察工作知識來源探測")
        self.assertEqual(lines.count(HEADING), 1)
        self.assertEqual(lines.count(LAW_HEADING), 1)
        self.assertLess(lines.index(HEADING), lines.index(LAW_HEADING))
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
        self.assertLessEqual(int(count.group()), 5)
        self.assertTrue(values[LABELS[2]].startswith(
            ("允許", "禁止", "無 robots.txt")))
        self.assertTrue(values[LABELS[3]].startswith("https://law.npa.gov.tw/"))
        case_query = values[LABELS[4]]
        self.assertTrue(case_query.startswith("https://")
                        or case_query == "官方頁面未載明")
        evidence = values[LABELS[7]]
        self.assertTrue(re.search(r"\b[1-5]\d\d\b", evidence)
                        or evidence.startswith("無法連線"))
        self.assertTrue(values[LABELS[8]].startswith(
            ("接進每日同步", "暫不接入", "需 owner 決定")))
        for line in section:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
