"""Tests for the CIB case-news list and openData JSON probe record."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "POLICE_KNOWLEDGE_SOURCES.md"
HEADING = "## 刑事警察局破案快訊與 openData 探測結果"
OLD_HEADING = "## 刑事警察局（www.cib.npa.gov.tw）新聞探測結果"
LABELS = [
    "- 探測日期：", "- 請求次數：", "- robots.txt：", "- 列表網址：",
    "- 列表前三筆：", "- openData 網址：", "- openData 格式：",
    "- 授權：", "- 更新頻率：", "- 實際抓取證據：", "- 建議下一步：",
]


class CibCaseNewsProbeTests(unittest.TestCase):
    def section(self):
        lines = DOC.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines[0], "# 警察工作知識來源探測")
        self.assertEqual(lines.count(HEADING), 1)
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
        self.assertTrue(values["- 列表網址："].startswith(
            "https://www.cib.npa.gov.tw/ch/app/news/list?module=news&id=1885"))
        self.assertTrue(values["- openData 網址："].startswith(
            ("https://www.cib.npa.gov.tw/ch/app/openData/", "官方頁面未載明")))
        self.assertTrue(values["- openData 格式："].startswith(
            ("JSON", "無法取得", "未請求")))
        news = values["- 列表前三筆："]
        if not news.startswith("未請求"):
            titles = re.findall(
                r"\d+\.\s*(.+?)（\d{3}-\d{2}-\d{2}）", news)
            self.assertEqual(len(titles), 3, news)
            for t in titles:
                self.assertLessEqual(len(t), 40, t)
        evidence = values["- 實際抓取證據："]
        self.assertIn("www.cib.npa.gov.tw/robots.txt", evidence)
        self.assertTrue(
            re.search(r"\b[1-5]\d\d\b", evidence) or "無法連線" in evidence)
        self.assertTrue(values["- 建議下一步："].startswith(
            ("接進每日同步", "暫不接入", "需 owner 決定")))
        for line in section:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
