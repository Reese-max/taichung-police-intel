"""Tests for the MOI main website (www.moi.gov.tw) open data declaration probe record."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "POLICE_KNOWLEDGE_SOURCES.md"
HEADING = "## 內政部全球資訊網資料開放宣告探測結果"
OTHER_HEADINGS = [
    "## 內政部主管法規查詢系統（glrs.moi.gov.tw）探測結果",
    "## 內政部主管法規警政分類清單（glrs.moi.gov.tw）探測結果",
]
LABELS = [
    "- 探測日期：", "- 請求次數：", "- robots.txt：", "- 宣告頁網址：",
    "- 授權：", "- 授權原文：", "- 適用範圍：", "- 實際抓取證據：",
    "- 建議下一步：",
]


class MoiOpenDataProbeTests(unittest.TestCase):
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

        self.assertRegex(values["- 探測日期："], r"^\d{4}-\d{2}-\d{2}")
        count = re.match(r"^\d+", values["- 請求次數："])
        self.assertIsNotNone(count)
        self.assertGreaterEqual(int(count.group()), 1)
        self.assertLessEqual(int(count.group()), 3)
        self.assertTrue(values["- robots.txt："].startswith(
            ("允許", "禁止", "無 robots.txt", "無法取得")))
        self.assertTrue(values["- 宣告頁網址："].startswith(
            ("https://www.moi.gov.tw/", "官方頁面未載明")))
        self.assertTrue(values["- 授權："].startswith(
            ("政府資料開放授權條款", "其他：", "官方頁面未載明")))
        quote = values["- 授權原文："]
        if quote != "官方頁面未載明":
            self.assertIn("「", quote)
            self.assertIn("」", quote)
            inner = quote[quote.index("「") + 1:quote.index("」")]
            self.assertLessEqual(len(inner), 120)
        evidence = values["- 實際抓取證據："]
        self.assertIn("www.moi.gov.tw/robots.txt", evidence)
        self.assertTrue(
            re.search(r"\b[1-5]\d\d\b", evidence) or "無法連線" in evidence)
        self.assertTrue(values["- 建議下一步："].startswith(
            ("接進每日同步", "暫不接入", "需 owner 決定")))
        for line in section:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
