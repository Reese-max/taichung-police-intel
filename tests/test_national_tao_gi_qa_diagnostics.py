import copy
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.tao_qa import TaoQaAdapter, qa_source
from national.adapters.tao_catalog import MEETING_URL
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PAGE_GI_ONLY = """<html><body>
<a href="/upload/41/2026101915084497550第37次會議：市政總質詢.pdf">市政總質詢</a>
<a href="/upload/41/2026102011140941877第38次會議：市政總質詢.pdf">市政總質詢</a>
</body></html>"""

PAGE_REPORT_ONLY = """<html><body>
<a href="/upload/41/2026100110000000000警察局工作報告.pdf">警察局工作報告</a>
</body></html>"""

TEXT = ("第37次會議：市政總質詢（115 年 9 月 30 日）\n"
        "王議員小明問：請說明交通違規取締。\n"
        "李警察局長答：本局已加強取締並調整勤務配置供參考。\n")

NON_POLICE_TEXT = ("第37次會議：市政總質詢（115 年 9 月 30 日）\n"
                   "王議員小明問：請說明交通違規取締。\n"
                   "交通局長答：本局已加強宣導並調整號誌時制秒數。\n")

NO_ANSWER_TEXT = ("第37次會議：市政總質詢（115 年 9 月 30 日）\n"
                  "王議員小明問：請說明交通違規取締。\n")


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TAO"]))


class TaoGiQaDiagnosticsTests(unittest.TestCase):
    def adapter(self, page=PAGE_GI_ONLY):
        source = derived_source()
        adapter = TaoQaAdapter(source, session=Mock(headers={}))

        def respond(url, max_bytes=None):
            if url == MEETING_URL:
                return Mock(content=page.encode("utf-8"))
            return Mock(content=b"%PDF")

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter

    def test_summary_counts_police_and_non_police_pdfs(self):
        source, adapter = self.adapter()
        with patch("national.adapters.tao_qa.pdf_text",
                   side_effect=[TEXT, NON_POLICE_TEXT]):
            records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 1)
        self.assertIn(
            "TAO QA interpellations: police answers in 1 of 2 PDFs; "
            "answerer labels seen: 李警察局長、交通局長",
            adapter.warnings)

    def test_summary_dedupes_labels_across_pdfs(self):
        source, adapter = self.adapter()
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 2)
        self.assertIn(
            "TAO QA interpellations: police answers in 2 of 2 PDFs; "
            "answerer labels seen: 李警察局長",
            adapter.warnings)

    def test_no_summary_when_no_interpellation_pdf_readable(self):
        source, adapter = self.adapter()
        with patch("national.adapters.tao_qa.pdf_text",
                   side_effect=ValueError("unreadable PDF")):
            records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertFalse(any(
            warning.startswith("TAO QA interpellations:")
            for warning in adapter.warnings))

    def test_no_summary_when_page_lists_only_work_reports(self):
        source, adapter = self.adapter(page=PAGE_REPORT_ONLY)
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            adapter.fetch(source, None)
        self.assertFalse(any(
            warning.startswith("TAO QA interpellations:")
            for warning in adapter.warnings))

    def test_summary_shows_none_when_no_answer_labels(self):
        source, adapter = self.adapter()
        with patch("national.adapters.tao_qa.pdf_text",
                   return_value=NO_ANSWER_TEXT):
            adapter.fetch(source, None)
        self.assertIn(
            "TAO QA interpellations: police answers in 0 of 2 PDFs; "
            "answerer labels seen: none",
            adapter.warnings)


if __name__ == "__main__":
    unittest.main()
