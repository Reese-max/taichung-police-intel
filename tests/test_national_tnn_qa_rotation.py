"""Tests for the weekly rotation mode of the Tainan proceedings council_qa adapter."""
import contextlib
import copy
from datetime import date
import importlib.util
import io
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.tnn_qa import TnnQaAdapter, qa_source
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PAGE = """<html><body><table><tbody>
<tr><td>2026/6/30</td><td>臺南市議會第4屆第6次定期會議事錄</td>
<td><a href="warehouse/ORCA/r6.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2026/1/15</td><td>臺南市議會第4屆第5次定期會議事錄</td>
<td><a href="warehouse/ORCA/r5.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2025/6/30</td><td>臺南市議會第4屆第4次定期會議事錄</td>
<td><a href="warehouse/ORCA/r4.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2025/1/15</td><td>臺南市議會第4屆第3次定期會議事錄</td>
<td><a href="warehouse/ORCA/r3.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2026/7/8</td><td>臺南市議會第4屆第10次臨時會議事錄</td>
<td><a href="warehouse/ORCA/x10.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
</tbody></table></body></html>"""

PAGE_ONE = """<html><body><table><tbody>
<tr><td>2026/6/30</td><td>臺南市議會第4屆第6次定期會議事錄</td>
<td><a href="warehouse/ORCA/r6.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2026/7/8</td><td>臺南市議會第4屆第10次臨時會議事錄</td>
<td><a href="warehouse/ORCA/x10.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
</tbody></table></body></html>"""

TEXT = ("時　間：中華民國115年5月12日(二)\n"
        "李議員小明：請說明詐騙案件統計。\n"
        "警察局林局長大華：今年詐騙案件較去年同期下降約兩成。\n")

BASE_URL = "https://www.tncc.gov.tw/warehouse/ORCA/"
R6_URL = BASE_URL + "r6.pdf"
R5_URL = BASE_URL + "r5.pdf"
R4_URL = BASE_URL + "r4.pdf"
R3_URL = BASE_URL + "r3.pdf"


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TNN"]))


def downloaded_urls(mock_response):
    return [call.args[0] for call in mock_response.call_args_list
            if call.kwargs.get("output_file") is not None]


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_tnn_qa_rotation", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class TnnQaRotationTests(unittest.TestCase):
    def adapter(self, today=None, backfill=False, page=PAGE):
        source = derived_source()
        adapter = TnnQaAdapter(
            source, session=Mock(headers={}), backfill=backfill, today=today)

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
            return Mock(content=page.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    def fetch(self, source, adapter):
        with patch("national.adapters.tnn_qa.pdf_pages", return_value=[TEXT]):
            return adapter.fetch(source, None)

    def test_rotation_first_window(self):
        source, adapter, mock_response = self.adapter(
            today=date.fromordinal(7 * 300))
        self.fetch(source, adapter)
        self.assertEqual(downloaded_urls(mock_response), [R6_URL, R5_URL])
        self.assertIn("TNN QA PDF cap reached: kept 2 of 4 "
                      "(rotation window 1 of 3)", adapter.warnings)

    def test_same_week_same_window(self):
        source, adapter, mock_response = self.adapter(
            today=date.fromordinal(7 * 300 + 6))
        self.fetch(source, adapter)
        self.assertEqual(downloaded_urls(mock_response), [R6_URL, R5_URL])

    def test_rotation_second_window(self):
        source, adapter, mock_response = self.adapter(
            today=date.fromordinal(7 * 301))
        self.fetch(source, adapter)
        self.assertEqual(downloaded_urls(mock_response), [R6_URL, R4_URL])

    def test_rotation_last_window(self):
        source, adapter, mock_response = self.adapter(
            today=date.fromordinal(7 * 302))
        self.fetch(source, adapter)
        self.assertEqual(downloaded_urls(mock_response), [R6_URL, R3_URL])
        self.assertTrue(any(
            warning.startswith("TNN QA PDF cap reached")
            and warning.endswith("(rotation window 3 of 3)")
            for warning in adapter.warnings))

    def test_no_today_keeps_newest_only(self):
        source, adapter, mock_response = self.adapter()
        self.fetch(source, adapter)
        self.assertEqual(downloaded_urls(mock_response), [R6_URL])

    def test_backfill_downloads_all(self):
        source, adapter, mock_response = self.adapter(
            backfill=True, today=date.fromordinal(7 * 300))
        self.fetch(source, adapter)
        self.assertEqual(downloaded_urls(mock_response),
                         [R6_URL, R5_URL, R4_URL, R3_URL])
        self.assertFalse(any(warning.startswith("TNN QA PDF cap reached")
                             for warning in adapter.warnings))

    def test_single_regular_entry_adds_no_cap_warning(self):
        source, adapter, mock_response = self.adapter(
            today=date.fromordinal(7 * 300), page=PAGE_ONE)
        self.fetch(source, adapter)
        self.assertEqual(downloaded_urls(mock_response), [R6_URL])
        self.assertFalse(any(warning.startswith("TNN QA PDF cap reached")
                             for warning in adapter.warnings))

    def test_today_must_be_date(self):
        with self.assertRaises(ValueError):
            TnnQaAdapter(derived_source(), session=Mock(headers={}),
                         today="2026-12-09")
        self.assertEqual(TnnQaAdapter.ROTATION_PDFS, 1)


class NationalSyncTnnQaRotationTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        runner = qa_source(SOURCES["N-COUNCIL-TNN"])["runner"]
        with patch.object(self.cli, "ADAPTERS", {"tnn_qa": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-COUNCIL-TNN-QA": "tnn_qa"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-TNN-QA", "status": "OK",
                    "exit_code": 0, "warnings": []}), \
                patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": runner}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor

    def test_daily_run_passes_today_date(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TNN-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(type(constructor.call_args.kwargs["today"]), date)

    def test_backfill_passes_no_today(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TNN-QA", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertNotIn("today", constructor.call_args.kwargs)


if __name__ == "__main__":
    unittest.main()
