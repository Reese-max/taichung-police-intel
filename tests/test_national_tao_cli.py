"""Tests for the offline Taoyuan police Q&A report CLI."""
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


class BuildRecordsTests(unittest.TestCase):
    def test_records_carry_date_and_url(self):
        result = cli.build_records(TEXT, U)
        self.assertEqual(len(result), 3)
        for item in result:
            self.assertEqual(item["date"], "2026-09-03")
            self.assertEqual(item["official_url"], U)
            self.assertEqual(list(item)[0], "date")
            self.assertEqual(list(item)[-1], "official_url")
        self.assertEqual(result[0], {
            "date": "2026-09-03",
            "councilor": "陳雅倫",
            "question_excerpt": "請說明詐騙案件統計。",
            "answerer": "廖警察局長",
            "answer_excerpt": "今年詐騙案件較去年下降。",
            "official_url": U,
        })

    def test_followups(self):
        result = cli.build_records(TEXT, U, followups=True)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["followup_terms"], ["會後提供", "書面資料"])
        self.assertEqual(result[0]["date"], "2026-09-03")
        self.assertEqual(result[0]["official_url"], U)

    def test_councilor_filter(self):
        result = cli.build_records(TEXT, U, councilor="黃婉如")
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["answerer"], "交通警察大隊長")
        self.assertEqual(cli.build_records(TEXT, U, councilor="王小明"), [])
        with self.assertRaises(ValueError):
            cli.build_records(TEXT, U, councilor="abc")

    def test_missing_date_is_none(self):
        result = cli.build_records("陳議員雅倫問：q\n廖警察局長答：a", U)
        self.assertEqual(len(result), 1)
        self.assertIsNone(result[0]["date"])


class ReportUrlTests(unittest.TestCase):
    def test_rejects_non_tycc_pdf_links(self):
        for url in (
            "http://www.tycc.gov.tw/upload/41/a.pdf",
            "https://evil.example/upload/41/a.pdf",
            "https://www.tycc.gov.tw/upload/42/a.pdf",
            "https://www.tycc.gov.tw/upload/41/a.doc",
            "https://www.tycc.gov.tw/upload/41/a.pdf?x=1",
            "https://www.tycc.gov.tw/upload/41/a.pdf#frag",
            "https://www.tycc.gov.tw:443/upload/41/a.pdf",
            "https://[unclosed/upload/41/a.pdf",
            "not a url",
            None,
            123,
        ):
            with self.subTest(url=url), self.assertRaises(ValueError):
                cli.report_url(url)

    def test_accepts_tycc_pdf_links(self):
        self.assertEqual(cli.report_url(U), U)
        self.assertEqual(cli.report_url("https://www.tycc.gov.tw/upload/41/A.PDF"),
                         "https://www.tycc.gov.tw/upload/41/A.PDF")


class MainTests(unittest.TestCase):
    def test_main_outputs_json(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "report.txt"
            path.write_text(TEXT, encoding="utf-8")
            output = io.StringIO()
            with contextlib.redirect_stdout(output):
                code = cli.main([str(path), "--url", U, "--followups"])
            self.assertEqual(code, 0)
            result = json.loads(output.getvalue())
            self.assertEqual(len(result), 1)
            self.assertEqual(result[0]["followup_terms"], ["會後提供", "書面資料"])

    def test_main_bad_url_returns_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "report.txt"
            path.write_text(TEXT, encoding="utf-8")
            errors = io.StringIO()
            with contextlib.redirect_stderr(errors):
                code = cli.main([str(path), "--url", "https://evil.example/a.pdf"])
            self.assertEqual(code, 1)
            self.assertEqual(json.loads(errors.getvalue())["status"], "ERROR")

    def test_main_missing_file_returns_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "missing.txt"
            errors = io.StringIO()
            with contextlib.redirect_stderr(errors):
                code = cli.main([str(path), "--url", U])
            self.assertEqual(code, 1)
            self.assertEqual(json.loads(errors.getvalue())["status"], "ERROR")


if __name__ == "__main__":
    unittest.main()
