"""Tests for the Executive Yuan Gazette open-data usage-page probe record."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "POLICE_KNOWLEDGE_SOURCES.md"
HEADING = "## 行政院公報開放資料使用說明頁探測結果"
OTHER_HEADINGS = [
    "## 行政院公報資訊網探測結果",
    "## 行政院公報警政署公告重新探測結果",
    "## 行政院公報開放資料授權探測結果",
]
LABELS = [
    "- 探測日期：", "- 請求次數：", "- robots.txt：", "- 使用說明頁網址：",
    "- 授權：", "- 授權原文：", "- 更新頻率：", "- 實際抓取證據：",
    "- 建議下一步：",
]


class GazetteUsageProbeTests(unittest.TestCase):
    def section(self):
        lines = DOC.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines[0], "# 警察工作知識來源探測")
        self.assertEqual(lines.count(HEADING), 1)
        for h in OTHER_HEADINGS:
            self.assertEqual(lines.count(h), 1, h)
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
        self.assertLessEqual(int(count.group()), 2)
        self.assertTrue(values[LABELS[2]].startswith(
            ("允許", "禁止", "無 robots.txt", "無法取得")))
        self.assertTrue(values[LABELS[3]].startswith(
            "https://gazette.nat.gov.tw/egFront/openData01.do"))
        self.assertTrue(values[LABELS[4]].startswith(
            ("政府資料開放授權條款", "其他：", "官方頁面未載明")))
        self.assertLessEqual(len(values[LABELS[5]]), 120)
        evidence = values[LABELS[7]]
        self.assertIn("gazette.nat.gov.tw/robots.txt", evidence)
        self.assertTrue(
            re.search(r"\b[1-5]\d\d\b", evidence) or "無法連線" in evidence)
        self.assertTrue(values[LABELS[8]].startswith(
            ("接進每日同步", "暫不接入", "需 owner 決定")))
        for line in section:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
