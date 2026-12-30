"""Tests for the NPA OPEN DATA list export probe record."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "POLICE_KNOWLEDGE_SOURCES.md"
HEADING = "## 警政署 OPEN DATA 資料集清單探測結果"
LABELS = [
    "- 探測日期：", "- 請求次數：", "- robots.txt：", "- 清單網址：",
    "- 輸出網址：", "- 資料集總數：", "- 資料集清單：", "- 已接入：",
    "- 實際抓取證據：", "- 建議下一步：",
]


class NpaOpenDataListProbeTests(unittest.TestCase):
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
        section_text = "\n".join(section)
        values = {}
        for label in LABELS:
            self.assertEqual(section_text.count(label), 1, label)
            matching = [line for line in section if line.startswith(label)]
            self.assertEqual(len(matching), 1, label)
            values[label] = matching[0][len(label):].strip()
            self.assertTrue(values[label], label)

        self.assertRegex(values[LABELS[0]], r"^\d{4}-\d{2}-\d{2}")
        self.assertGreaterEqual(values[LABELS[0]], "2026-12-15")
        count = re.match(r"^\d+", values[LABELS[1]])
        self.assertIsNotNone(count)
        self.assertGreaterEqual(int(count.group()), 1)
        self.assertLessEqual(int(count.group()), 3)
        self.assertTrue(values[LABELS[2]].startswith(
            ("允許", "禁止", "無 robots.txt", "無法取得")))
        self.assertIn("module=wg051&id=2177", values[LABELS[3]])
        total = re.match(r"^\d+", values[LABELS[5]])
        self.assertIsNotNone(total)
        self.assertGreaterEqual(int(total.group()), 0)
        dslist = values[LABELS[6]]
        self.assertTrue(
            dslist.startswith("官方頁面未載明")
            or len(re.findall(r"data\.gov\.tw/dataset/\d+", dslist)) >= 5)
        evidence = values[LABELS[8]]
        self.assertIn("npa.gov.tw", evidence)
        self.assertTrue(
            re.search(r"\b[1-5]\d\d\b", evidence) or "無法連線" in evidence)
        self.assertTrue(values[LABELS[9]].startswith(
            ("接進每日同步", "暫不接入", "需 owner 決定")))
        for line in section:
            if line.startswith(LABELS[6]):
                self.assertLessEqual(len(line), 2000, line[:60])
            else:
                self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
