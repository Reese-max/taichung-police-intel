"""Tests for the opendata.judicial.gov.tw Judicial Yuan open data probe record."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "POLICE_KNOWLEDGE_SOURCES.md"
HEADING = "## 司法院資料開放平臺（opendata.judicial.gov.tw）探測結果"
LABELS = [
    "- 探測日期：", "- 請求次數：", "- robots.txt：", "- 資料集列表網址：",
    "- 裁判書取得方式：", "- 授權：", "- 更新頻率：", "- 實際抓取證據：",
    "- 建議下一步：",
]


class JudicialOpendataProbeTests(unittest.TestCase):
    def section(self):
        lines = DOC.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines[0], "# 警察工作知識來源探測")
        self.assertEqual(lines.count(HEADING), 1)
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
        for i, label in enumerate(LABELS):
            self.assertTrue(section[i].startswith(label), section[i])
            values[label] = section[i][len(label):].strip()
            self.assertTrue(values[label], label)

        self.assertRegex(values[LABELS[0]], r"^\d{4}-\d{2}-\d{2}")
        self.assertGreaterEqual(values[LABELS[0]][:10], "2026-12-24")
        count = re.match(r"^\d+", values[LABELS[1]])
        self.assertIsNotNone(count)
        self.assertGreaterEqual(int(count.group()), 1)
        self.assertLessEqual(int(count.group()), 2)
        self.assertTrue(values[LABELS[2]].startswith(
            ("允許", "禁止", "無 robots.txt", "無法取得")))
        self.assertTrue(values[LABELS[3]].startswith(
            ("https://opendata.judicial.gov.tw/", "官方頁面未載明")))
        self.assertTrue(values[LABELS[5]].startswith(
            ("政府資料開放授權條款", "其他：", "官方頁面未載明")))
        evidence = values[LABELS[7]]
        self.assertIn("opendata.judicial.gov.tw/robots.txt", evidence)
        self.assertTrue(
            re.search(r"\b[1-5]\d\d\b", evidence) or "無法連線" in evidence)
        self.assertTrue(values[LABELS[8]].startswith(
            ("接進每日同步", "暫不接入", "需 owner 決定")))
        self.assertIn("官方連結", values[LABELS[8]])
        for line in section:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
