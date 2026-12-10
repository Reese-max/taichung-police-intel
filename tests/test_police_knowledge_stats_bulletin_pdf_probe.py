"""Tests for the NPA police statistics bulletin PDF text-layer probe record."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "POLICE_KNOWLEDGE_SOURCES.md"
HEADING = "## 警政統計通報 PDF 文字層探測結果"
LIST_HEADING = "## 警政統計通報（內政部警政署）探測結果"
LABELS = [
    "- 探測日期：", "- 請求次數：", "- robots.txt：", "- 通報標題：",
    "- 文件頁網址：", "- PDF 網址：", "- 文字層：", "- 頁數：",
    "- 擷取樣本：", "- 實際抓取證據：", "- 建議下一步：",
]


class StatsBulletinPdfProbeTests(unittest.TestCase):
    def section(self):
        lines = DOC.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines[0], "# 警察工作知識來源探測")
        self.assertEqual(lines.count(HEADING), 1)
        self.assertEqual(lines.count(LIST_HEADING), 1)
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
        self.assertTrue(values[LABELS[2]].startswith(
            ("允許", "禁止", "無 robots.txt", "無法取得")))
        self.assertTrue(values[LABELS[4]].startswith(
            ("https://www.npa.gov.tw/", "官方頁面未載明")))
        self.assertTrue(values[LABELS[5]].startswith(
            ("https://www.npa.gov.tw/", "未取得")))
        self.assertTrue(values[LABELS[6]].startswith(
            ("有", "無", "未取得")))
        self.assertTrue(values[LABELS[7]].isdigit()
                        or values[LABELS[7]].startswith("未取得"))
        self.assertLessEqual(len(values[LABELS[8]]), 120)
        self.assertIn("npa.gov.tw/robots.txt", values[LABELS[9]])
        self.assertTrue(values[LABELS[10]].startswith(
            ("接進每日同步", "暫不接入", "需 owner 決定")))
        for line in section:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
