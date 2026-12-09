import contextlib
import copy
import importlib.util
import io
import json
import unittest
from datetime import date, datetime
from pathlib import Path
from unittest.mock import Mock, patch

from national.adapters.ntp_qa import (
    INDEX_URL,
    NtpQaAdapter,
    qa_source,
)
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
NWT = SOURCES["N-COUNCIL-NWT"]

BOOK1_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAnnex"
             "?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02")
BOOK2_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAnnex"
             "?cBookMdslID=01afc4aa-1960-4ac7-976f-383fa0d59e1d")
A1_URL = "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/a1.pdf"
A2_URL = "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/a2.pdf"
A3_URL = "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/a3.pdf"
B1_URL = "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202201/b1.pdf"
B2_URL = "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202201/b2.pdf"
ALL_PDFS = [A1_URL, A2_URL, A3_URL, B1_URL, B2_URL]

INDEX_PAGE = """<html><body>
<a href="/Home/BookAgenda?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02">第4屆第8次定期會</a>
<a href="/Home/BookAgenda?cBookMdslID=01afc4aa-1960-4ac7-976f-383fa0d59e1d">第3屆第2次定期會</a>
</body></html>"""

BOOK1_PAGE = """<html><body>
<a href="/Mam/BookAnnex/202108/a1.pdf">7月30日王議員小明個人書面質詢及答復</a>
<a href="/Mam/BookAnnex/202108/a2.pdf">8月5日陳議員小華個人書面質詢及答復</a>
<a href="/Mam/BookAnnex/202108/a3.pdf">8月12日林議員秀英個人書面質詢及答復</a>
</body></html>"""

BOOK2_PAGE = """<html><body>
<a href="/Mam/BookAnnex/202201/b1.pdf">12月20日李議員大華個人書面質詢及答復</a>
<a href="/Mam/BookAnnex/202201/b2.pdf">12月25日周議員建成個人書面質詢及答復</a>
</body></html>"""

TEXT = ("質詢事項：請說明詐騙案件統計。\n"
        "答復內容：今年詐騙案件較去年下降。\n"
        "承辦局（處、會）：新北市政府警察局\n")


def derived_source():
    return qa_source(copy.deepcopy(NWT))


def downloaded_urls(mock_response):
    return [call.args[0] for call in mock_response.call_args_list
            if call.kwargs.get("output_file") is not None]


def page_urls(mock_response):
    return [call.args[0] for call in mock_response.call_args_list
            if call.kwargs.get("output_file") is None]


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_ntp_qa_rotation",
        Path(ROOT) / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NtpQaRotationTests(unittest.TestCase):
    def adapter(self, backfill=False, today=None):
        source = derived_source()
        adapter = NtpQaAdapter(source, session=Mock(headers={}),
                               backfill=backfill, today=today)
        pages = {INDEX_URL: INDEX_PAGE, BOOK1_URL: BOOK1_PAGE,
                 BOOK2_URL: BOOK2_PAGE}

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
                return Mock(content=b"")
            return Mock(content=pages[url].encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    def test_even_ordinal_rotates_first_older_window(self):
        source, adapter, mock_response = self.adapter(
            today=date.fromordinal(738000))
        with patch.object(NtpQaAdapter, "MAX_PDFS", 1), \
                patch.object(NtpQaAdapter, "ROTATION_PDFS", 2), \
                patch("national.adapters.ntp_qa.pdf_pages",
                      return_value=[TEXT]):
            adapter.fetch(source, None)
        self.assertEqual(page_urls(mock_response),
                         [INDEX_URL, BOOK1_URL, BOOK2_URL])
        self.assertEqual(downloaded_urls(mock_response),
                         [A1_URL, A2_URL, A3_URL])
        self.assertIn(
            "NTP QA PDF cap reached: kept 3 of 5 "
            "(rotation window 1 of 2)", adapter.warnings)

    def test_odd_ordinal_rotates_second_older_window(self):
        source, adapter, mock_response = self.adapter(
            today=date.fromordinal(738001))
        with patch.object(NtpQaAdapter, "MAX_PDFS", 1), \
                patch.object(NtpQaAdapter, "ROTATION_PDFS", 2), \
                patch("national.adapters.ntp_qa.pdf_pages",
                      return_value=[TEXT]):
            adapter.fetch(source, None)
        self.assertEqual(downloaded_urls(mock_response),
                         [A1_URL, B1_URL, B2_URL])
        self.assertIn(
            "NTP QA PDF cap reached: kept 3 of 5 "
            "(rotation window 2 of 2)", adapter.warnings)

    def test_rotation_windows_cover_all_pdfs(self):
        downloaded = []
        for ordinal in (738000, 738001):
            source, adapter, mock_response = self.adapter(
                today=date.fromordinal(ordinal))
            with patch.object(NtpQaAdapter, "MAX_PDFS", 1), \
                    patch.object(NtpQaAdapter, "ROTATION_PDFS", 2), \
                    patch("national.adapters.ntp_qa.pdf_pages",
                          return_value=[TEXT]):
                adapter.fetch(source, None)
            downloaded.extend(downloaded_urls(mock_response))
        self.assertEqual(set(downloaded), set(ALL_PDFS))

    def test_large_rotation_window_keeps_all_without_cap_warning(self):
        source, adapter, mock_response = self.adapter(
            today=date.fromordinal(738000))
        with patch.object(NtpQaAdapter, "MAX_PDFS", 1), \
                patch.object(NtpQaAdapter, "ROTATION_PDFS", 10), \
                patch("national.adapters.ntp_qa.pdf_pages",
                      return_value=[TEXT]):
            adapter.fetch(source, None)
        self.assertEqual(downloaded_urls(mock_response), ALL_PDFS)
        self.assertFalse(any(
            warning.startswith("NTP QA PDF cap reached")
            for warning in adapter.warnings))

    def test_no_today_keeps_early_stop_behaviour(self):
        source, adapter, mock_response = self.adapter()
        with patch.object(NtpQaAdapter, "MAX_PDFS", 1), \
                patch("national.adapters.ntp_qa.pdf_pages",
                      return_value=[TEXT]):
            adapter.fetch(source, None)
        self.assertEqual(page_urls(mock_response), [INDEX_URL, BOOK1_URL])
        self.assertEqual(downloaded_urls(mock_response), [A1_URL])
        self.assertIn("NTP QA PDF cap reached: kept 1", adapter.warnings)

    def test_backfill_ignores_today(self):
        source, adapter, mock_response = self.adapter(
            backfill=True, today=date.fromordinal(738000))
        with patch.object(NtpQaAdapter, "BACKFILL_MAX_PDFS", 2), \
                patch("national.adapters.ntp_qa.pdf_pages",
                      return_value=[TEXT]):
            adapter.fetch(source, None)
        self.assertEqual(downloaded_urls(mock_response), [A1_URL, A2_URL])
        self.assertFalse(any("rotation" in warning
                             for warning in adapter.warnings))

    def test_today_must_be_a_date(self):
        with self.assertRaises(ValueError):
            NtpQaAdapter(derived_source(), session=Mock(headers={}),
                         today="2026-12-09")
        with self.assertRaises(ValueError):
            NtpQaAdapter(derived_source(), session=Mock(headers={}),
                         today=datetime(2026, 12, 9))
        self.assertEqual(NtpQaAdapter.ROTATION_PDFS, 20)


class NationalSyncNtpQaTodayTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"ntp_qa": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-COUNCIL-NWT-QA": "ntp_qa"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-NWT-QA", "status": "OK",
                    "exit_code": 0, "warnings": []}), \
                patch.dict(self.cli.os.environ,
                           {"NATIONAL_RUNNER": NWT["runner"]}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor

    def test_daily_run_passes_today(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-NWT-QA", "--dry-run"])
        self.assertEqual(code, 0)
        kwargs = constructor.call_args.kwargs
        self.assertEqual(set(kwargs), {"backfill", "today"})
        self.assertIs(kwargs["backfill"], False)
        self.assertIs(type(kwargs["today"]), date)

    def test_backfill_run_omits_today(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-NWT-QA", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        self.assertEqual(constructor.call_args.kwargs, {"backfill": True})


if __name__ == "__main__":
    unittest.main()
