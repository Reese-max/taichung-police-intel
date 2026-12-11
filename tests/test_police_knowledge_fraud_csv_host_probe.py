"""Tests for the opdadm.moi.gov.tw anti-fraud dashboard CSV host probe record."""
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "POLICE_KNOWLEDGE_SOURCES.md"
HEADING = "## 打詐儀錶板 CSV 下載主機探測結果"
OLD_HEADING = "## 打詐儀錶板資料集重新探測結果"
LABELS = [
    "- 探測日期：", "- 請求次數：", "- robots.txt：", "- CSV 網址：",
    "- 欄位：", "- 資料筆數與期間：", "- 實際抓取證據：",
    "- 建議下一步：",
]


class FraudCsvHostProbeTests(unittest.TestCase):
    def section(self):
        lines = DOC.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines[0], "# 警察工作知識來源探測")
        self.assertEqual(lines.count(HEADING), 1)
        self.assertEqual(lines.count(OLD_HEADING), 1)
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
        self.assertGreaterEqual(values[LABELS[0]], "2026-12-11")
        count = re.match(r"^\d+", values[LABELS[1]])
        self.assertIsNotNone(count)
        self.assertGreaterEqual(int(count.group()), 1)
        self.assertLessEqual(int(count.group()), 2)
        self.assertTrue(values[LABELS[2]].startswith(
            ("允許", "禁止", "無 robots.txt", "無法取得")))
        self.assertIn("opdadm.moi.gov.tw", values[LABELS[3]])
        self.assertIn("A5BEF027-71D5-4967-BC5E-2B3320A81C13",
                      values[LABELS[3]])
        evidence = values[LABELS[6]]
        self.assertIn("opdadm.moi.gov.tw/robots.txt", evidence)
        self.assertTrue(
            re.search(r"\b[1-5]\d\d\b", evidence) or "無法連線" in evidence)
        self.assertTrue(values[LABELS[7]].startswith(
            ("接進每日同步", "暫不接入", "需 owner 決定")))
        for line in section:
            self.assertLessEqual(len(line), 400, line[:60])


if __name__ == "__main__":
    unittest.main()
