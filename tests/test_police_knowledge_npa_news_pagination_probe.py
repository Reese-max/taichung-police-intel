"""Tests for the NPA press release list pagination probe record."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "POLICE_KNOWLEDGE_SOURCES.md"
HEADING = "## 警政署新聞稿列表分頁探測結果"
OLD_HEADING = "## 警政署新聞稿探測結果"
LABELS = [
    "- 探測日期：", "- 請求次數：", "- robots.txt：", "- 第 1 頁網址：",
    "- 分頁網址格式：", "- 總頁數與總筆數：", "- 第 2 頁前三筆：",
    "- 實際抓取證據：", "- 建議下一步：",
]


class NpaNewsPaginationProbeTests(unittest.TestCase):
    def section(self):
        lines = DOC.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines[0], "# 警察工作知識來源探測")
        self.assertEqual(lines.count(HEADING), 1)
        self.assertEqual(lines.count(OLD_HEADING), 1)
        self.assertLess(lines.index(OLD_HEADING), lines.index(HEADING))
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

        self.assertRegex(values["- 探測日期："], r"^\d{4}-\d{2}-\d{2}")
        count = re.match(r"^\d+", values["- 請求次數："])
        self.assertIsNotNone(count)
        self.assertGreaterEqual(int(count.group()), 1)
        self.assertLessEqual(int(count.group()), 3)
        self.assertTrue(values["- robots.txt："].startswith(
            ("允許", "禁止", "無 robots.txt", "無法取得")))
        self.assertTrue(values["- 第 1 頁網址："].startswith(
            "https://www.npa.gov.tw/ch/app/news/list?module=news&id=2139"))
        self.assertTrue(values["- 分頁網址格式："].startswith(
            ("https://www.npa.gov.tw/", "非 GET 分頁", "官方頁面未載明")))
        self.assertTrue(values["- 總頁數與總筆數："].startswith(
            ("共", "官方頁面未載明")))
        news = values["- 第 2 頁前三筆："]
        if not news.startswith("未請求"):
            titles = re.findall(
                r"\d+\.\s*(.+?)（\d{3}-\d{2}-\d{2}）", news)
            self.assertEqual(len(titles), 3, news)
            for t in titles:
                self.assertLessEqual(len(t), 40, t)
        evidence = values["- 實際抓取證據："]
        self.assertIn("www.npa.gov.tw/robots.txt", evidence)
        self.assertTrue(
            re.search(r"\b[1-5]\d\d\b", evidence) or "無法連線" in evidence)
        self.assertTrue(values["- 建議下一步："].startswith(
            ("接進每日同步", "暫不接入", "需 owner 決定")))
        for line in section:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
