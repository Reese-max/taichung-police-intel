"""Tests for the NPA police statistics source probe record."""
import re
from pathlib import Path
from urllib.parse import urlsplit
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "POLICE_KNOWLEDGE_SOURCES.md"
HEADING = "## 警政統計（內政部警政署）探測結果"
LABELS = [
    "- 探測日期：", "- 請求次數：", "- robots.txt：", "- 統計頁網址：",
    "- 開放資料或下載網址：", "- 授權：", "- 更新頻率：", "- 實際抓取證據：",
    "- 建議下一步：",
]


class StatsProbeTests(unittest.TestCase):
    def section(self):
        lines = DOC.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines[0], "# 警察工作知識來源探測")
        self.assertEqual(lines.count(HEADING), 1)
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
        self.assertTrue(values[LABELS[2]].startswith(("允許", "禁止", "無 robots.txt")))
        self.assertTrue(values[LABELS[3]].startswith("https://"))
        host = urlsplit(values[LABELS[3]].split()[0]).netloc
        self.assertTrue(host.endswith("npa.gov.tw"), host)
        open_data = values[LABELS[4]]
        self.assertTrue(open_data.startswith("https://") or open_data == "官方頁面未載明")
        self.assertIn("robots.txt", values[LABELS[7]])
        self.assertRegex(values[LABELS[7]], r"\b[1-5]\d\d\b")
        self.assertTrue(values[LABELS[8]].startswith(
            ("接進每日同步", "暫不接入", "需 owner 決定")))
        for line in section:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
