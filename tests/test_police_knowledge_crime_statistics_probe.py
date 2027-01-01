"""Tests for the NPA crime and missing-person datasets probe record."""
import datetime
import re
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs" / "govintel" / "POLICE_KNOWLEDGE_SOURCES.md"
HEADING = "## 警政犯罪與失蹤人口統計資料集探測結果"
LABELS = [
    "- 探測日期：", "- 請求次數：", "- robots.txt：", "- 授權：",
    "- 實際抓取證據：", "- 建議下一步：",
]
DATASET_LABELS = ["- 資料集 24305：", "- 資料集 13166：", "- 資料集 176408："]
ITEMS = [
    "標題=", "更新頻率=", "下載網址=", "格式=", "欄位=",
    "筆數=", "期間=", "地區=", "範例=", "紀錄對應=",
]


class CrimeStatisticsProbeTests(unittest.TestCase):
    def section(self):
        lines = DOC.read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines.count(HEADING), 1)
        start = lines.index(HEADING) + 1
        end = next((i for i in range(start, len(lines))
                    if lines[i].startswith("#")), len(lines))
        return lines[start:end]

    def test_general_labels(self):
        section = self.section()
        values = {}
        for label in LABELS + DATASET_LABELS:
            matching = [line for line in section if line.startswith(label)]
            self.assertEqual(len(matching), 1, label)
            values[label] = matching[0][len(label):].strip()
            self.assertTrue(values[label], label)

        self.assertRegex(values[LABELS[0]], r"^\d{4}-\d{2}-\d{2}$")
        probe_date = datetime.date.fromisoformat(values[LABELS[0]])
        self.assertGreaterEqual(probe_date, datetime.date(2027, 1, 1))
        count = re.match(r"^\d+", values[LABELS[1]])
        self.assertIsNotNone(count)
        self.assertGreaterEqual(int(count.group()), 1)
        self.assertLessEqual(int(count.group()), 12)

        evidence = values[LABELS[4]]
        self.assertIn("data.gov.tw", evidence)
        self.assertTrue(
            re.search(r"\b\d{3}\b", evidence) or "無法連線" in evidence)

        next_step = values[LABELS[5]]
        self.assertTrue(next_step.startswith(
            ("接進每日同步", "暫不接入", "需 owner 決定")))
        self.assertTrue(
            any(ds in next_step for ds in ("24305", "13166", "176408")))

    def test_dataset_lines(self):
        section = self.section()
        for label in DATASET_LABELS:
            line = next(l for l in section if l.startswith(label))
            positions = []
            for item in ITEMS:
                pos = line.find(item)
                self.assertGreaterEqual(pos, 0, (label, item))
                positions.append(pos)
                end = line.find("；", pos + len(item))
                value = line[pos + len(item):end if end != -1 else None].strip()
                self.assertTrue(value, (label, item))
            self.assertEqual(positions, sorted(positions), label)
            dl = line.find("下載網址=") + len("下載網址=")
            self.assertTrue(
                line[dl:].startswith("https://")
                or line[dl:].startswith("未取得"), label)

    def test_line_lengths(self):
        for line in self.section():
            self.assertLessEqual(len(line), 1500, line[:60])
            pos = line.find("範例=")
            if pos != -1:
                start = pos + len("範例=")
                end = line.find("；", start)
                sample = line[start:end if end != -1 else None]
                self.assertLessEqual(len(sample), 120, line[:60])


if __name__ == "__main__":
    unittest.main()
