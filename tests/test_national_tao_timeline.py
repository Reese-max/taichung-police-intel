"""Tests for the --timeline option of the Taoyuan police Q&A report CLI."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("tao_cli", ROOT / "scripts/national-tao-qa.py")
cli = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(cli)

U = ("https://www.tycc.gov.tw/upload/41/"
     "2026092314112461917第20次會議：警察局工作報告及說明.pdf")

TEXT = (
    "(二十)警察局（115 年 9 月 3 日）\n"
    "陳議員雅倫問：請說明詐騙案件統計。\n"
    "廖警察局長答：今年詐騙案件較去年下降。\n"
    "再問：請提供各分局數據。\n"
    "廖警察局長答：會後提供書面資料。\n"
    "李議員家豪問：路口監視器何時修復？\n"
    "請局長回答：這句不是標記\n"
    "黃議員婉如問：酒駕取締？\n"
    "交通警察大隊長答：持續加強。"
)


class TimelineBuildRecordsTests(unittest.TestCase):
    def test_timeline_lists_matching_answers(self):
        self.assertEqual(cli.build_records(TEXT, U, timeline="詐騙"), [
            {
                "date": "2026-09-03",
                "councilor": "陳雅倫",
                "answerer": "廖警察局長",
                "question_excerpt": "請說明詐騙案件統計。",
                "answer_excerpt": "今年詐騙案件較去年下降。",
                "official_url": U,
            },
        ])

    def test_timeline_matches_answer_text(self):
        result = cli.build_records(TEXT, U, timeline="提供")
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["councilor"], "陳雅倫")
        self.assertEqual(result[0]["answer_excerpt"], "會後提供書面資料。")

    def test_timeline_councilor_filter(self):
        self.assertEqual(
            cli.build_records(TEXT, U, timeline="詐騙", councilor="黃婉如"), [])
        result = cli.build_records(TEXT, U, timeline="酒駕", councilor="黃婉如")
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["answerer"], "交通警察大隊長")

    def test_timeline_no_match(self):
        self.assertEqual(cli.build_records(TEXT, U, timeline="颱風"), [])

    def test_timeline_forecast_conflict(self):
        with self.assertRaises(ValueError):
            cli.build_records(TEXT, U, timeline="詐騙", forecast=True)

    def test_timeline_followups_conflict(self):
        with self.assertRaises(ValueError):
            cli.build_records(TEXT, U, timeline="詐騙", followups=True)

    def test_timeline_blank_keyword(self):
        with self.assertRaises(ValueError):
            cli.build_records(TEXT, U, timeline="   ")

    def test_timeline_off_by_default(self):
        self.assertEqual(len(cli.build_records(TEXT, U)), 3)


class TimelineMainTests(unittest.TestCase):
    def test_main_timeline_outputs_answers(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "report.txt"
            path.write_text(TEXT, encoding="utf-8")
            output = io.StringIO()
            with contextlib.redirect_stdout(output):
                code = cli.main([str(path), "--url", U, "--timeline", "詐騙"])
            self.assertEqual(code, 0)
            result = json.loads(output.getvalue())
            self.assertEqual(len(result), 1)
            self.assertEqual(result[0]["councilor"], "陳雅倫")

    def test_main_timeline_forecast_conflict(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "report.txt"
            path.write_text(TEXT, encoding="utf-8")
            errors = io.StringIO()
            with contextlib.redirect_stderr(errors):
                code = cli.main(
                    [str(path), "--url", U, "--timeline", "詐騙", "--forecast"])
            self.assertEqual(code, 1)
            self.assertEqual(json.loads(errors.getvalue())["status"], "ERROR")


if __name__ == "__main__":
    unittest.main()
