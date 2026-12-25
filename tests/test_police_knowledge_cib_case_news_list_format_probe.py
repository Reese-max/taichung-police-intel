"""Tests for the CIB case-news list item format probe record."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "POLICE_KNOWLEDGE_SOURCES.md"
HEADING = "## 刑事警察局破案快訊列表條目格式探測結果"
PREV_HEADING = "## 刑事警察局資料開放宣告探測結果"
LABELS = [
    "- 探測日期：", "- 請求次數：", "- robots.txt：", "- 列表網址：",
    "- 條目連結格式：", "- 日期標示：", "- 前三筆條目：", "- 分頁格式：",
    "- 是否可沿用 npa_news.py：", "- 與警政署新聞重疊：",
    "- 實際抓取證據：", "- 建議下一步：",
]


class CibCaseNewsListFormatProbeTests(unittest.TestCase):
    def section(self):
        lines = DOC.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines[0], "# 警察工作知識來源探測")
        self.assertEqual(lines.count(HEADING), 1)
        self.assertLess(lines.index(PREV_HEADING), lines.index(HEADING))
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
        self.assertTrue(values["- 條目連結格式："].startswith((
            "/ch/app/news/view",
            "https://www.cib.npa.gov.tw/ch/app/news/view",
            "官方頁面未載明")))
        first3 = values["- 前三筆條目："]
        if not first3.startswith("官方頁面未載明"):
            self.assertGreaterEqual(first3.count("；"), 2)
            self.assertGreaterEqual(first3.count("｜"), 3)
        self.assertTrue(values["- 是否可沿用 npa_news.py："].startswith(
            ("可以", "不可以", "需參數化")))
        overlap = values["- 與警政署新聞重疊："]
        self.assertTrue(
            re.match(r"^\d+/\d+", overlap) or overlap.startswith("無法判定"),
            overlap)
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
