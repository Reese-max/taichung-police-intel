"""Tests for the --backfill mode of the Taoyuan police work-report council_qa adapter."""
import contextlib
import copy
import importlib.util
import io
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.tao_catalog import MEETING_URL
from national.adapters.tao_qa import TaoQaAdapter, qa_source
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PAGE = """<html><body>
<a href="/upload/41/2026092314112461917第20次會議：警察局工作報告及說明.pdf">警察局工作報告</a>
<a href="/upload/41/20260601093000000第10次會議：警察局工作報告及說明.pdf">警察局工作報告</a>
<a href="/upload/41/20260301093000000第8次會議：警察局工作報告及說明.pdf">警察局工作報告</a>
<a href="/upload/41/20251201093000000第6次會議：警察局工作報告及說明.pdf">警察局工作報告</a>
<a href="/upload/41/20250901093000000第4次會議：警察局工作報告及說明.pdf">警察局工作報告</a>
</body></html>"""

TEXT = ("(二十)警察局（115 年 9 月 3 日）\n"
        "陳議員雅倫問：請說明詐騙案件統計。\n"
        "廖警察局長答：今年詐騙案件較去年同期下降約兩成。\n")

PDF_URLS = [
    "https://www.tycc.gov.tw/upload/41/2026092314112461917第20次會議：警察局工作報告及說明.pdf",
    "https://www.tycc.gov.tw/upload/41/20260601093000000第10次會議：警察局工作報告及說明.pdf",
    "https://www.tycc.gov.tw/upload/41/20260301093000000第8次會議：警察局工作報告及說明.pdf",
    "https://www.tycc.gov.tw/upload/41/20251201093000000第6次會議：警察局工作報告及說明.pdf",
    "https://www.tycc.gov.tw/upload/41/20250901093000000第4次會議：警察局工作報告及說明.pdf",
]


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TAO"]))


def downloaded_urls(mock_response):
    return [call.args[0] for call in mock_response.call_args_list
            if call.args[0] != MEETING_URL]


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_tao_qa_backfill", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class TaoQaBackfillTests(unittest.TestCase):
    def adapter(self, backfill=False):
        source = derived_source()
        adapter = TaoQaAdapter(
            source, session=Mock(headers={}), backfill=backfill)

        def respond(url, *, max_bytes, **kwargs):
            if url == MEETING_URL:
                return Mock(content=PAGE.encode("utf-8"))
            return Mock(content=b"%PDF-1")

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    def test_default_mode_rotates_older_reports(self):
        source, adapter, mock_response = self.adapter()
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            adapter.fetch(source, None)
        self.assertEqual(downloaded_urls(mock_response), PDF_URLS)
        self.assertFalse(any(warning.startswith("TAO QA report cap reached")
                             for warning in adapter.warnings))

    def test_backfill_fetches_older_report_pdfs(self):
        source, adapter, mock_response = self.adapter(backfill=True)
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            adapter.fetch(source, None)
        self.assertEqual(downloaded_urls(mock_response), PDF_URLS)
        self.assertFalse(any(warning.startswith("TAO QA report cap reached")
                             for warning in adapter.warnings))

    def test_backfill_cap_applies(self):
        source, adapter, mock_response = self.adapter(backfill=True)
        with patch.object(TaoQaAdapter, "BACKFILL_MAX_REPORTS", 2), \
                patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            adapter.fetch(source, None)
        self.assertEqual(downloaded_urls(mock_response), PDF_URLS[:2])
        self.assertTrue(any(warning.startswith("TAO QA report cap reached")
                            for warning in adapter.warnings))

    def test_backfill_must_be_bool(self):
        with self.assertRaises(ValueError):
            TaoQaAdapter(derived_source(), session=Mock(headers={}),
                         backfill="yes")
        self.assertEqual(TaoQaAdapter.BACKFILL_MAX_REPORTS, 16)
        self.assertEqual(TaoQaAdapter.MAX_REPORTS, 4)


class NationalSyncTaoQaBackfillTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        runner = qa_source(SOURCES["N-COUNCIL-TAO"])["runner"]
        with patch.object(self.cli, "ADAPTERS", {"tao_qa": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-COUNCIL-TAO-QA": "tao_qa"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-TAO-QA", "status": "OK",
                    "exit_code": 0, "warnings": []}), \
                patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": runner}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor

    def test_backfill_flag_reaches_adapter(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TAO-QA", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(constructor.call_args.kwargs["backfill"], True)

    def test_daily_run_passes_backfill_false(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TAO-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(constructor.call_args.kwargs["backfill"], False)


if __name__ == "__main__":
    unittest.main()
