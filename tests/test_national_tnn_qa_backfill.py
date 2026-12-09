"""Tests for the --backfill mode of the Tainan proceedings council_qa adapter."""
import contextlib
import copy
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
<tr><td>2026/7/8</td><td>臺南市議會第4屆第10次臨時會議事錄</td>
<td><a href="warehouse/ORCA/x10.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
</tbody></table></body></html>"""

TEXT = ("時　間：中華民國115年5月12日(二)\n"
        "李議員小明：請說明詐騙案件統計。\n"
        "警察局林局長大華：今年詐騙案件較去年同期下降約兩成。\n")

R6_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r6.pdf"
R5_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r5.pdf"


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TNN"]))


def downloaded_urls(mock_response):
    return [call.args[0] for call in mock_response.call_args_list
            if call.kwargs.get("output_file") is not None]


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_tnn_qa_backfill", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class TnnQaBackfillTests(unittest.TestCase):
    def adapter(self, backfill=False):
        source = derived_source()
        adapter = TnnQaAdapter(
            source, session=Mock(headers={}), backfill=backfill)

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
            return Mock(content=PAGE.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    def test_default_mode_fetches_newest_only(self):
        source, adapter, mock_response = self.adapter()
        with patch("national.adapters.tnn_qa.pdf_pages", return_value=[TEXT]):
            adapter.fetch(source, None)
        self.assertEqual(downloaded_urls(mock_response), [R6_URL])
        self.assertTrue(any(warning.startswith("TNN QA PDF cap reached")
                            for warning in adapter.warnings))

    def test_backfill_fetches_older_regular_pdfs(self):
        source, adapter, mock_response = self.adapter(backfill=True)
        with patch("national.adapters.tnn_qa.pdf_pages", return_value=[TEXT]):
            adapter.fetch(source, None)
        self.assertEqual(downloaded_urls(mock_response), [R6_URL, R5_URL])
        self.assertFalse(any(warning.startswith("TNN QA PDF cap reached")
                             for warning in adapter.warnings))

    def test_backfill_cap_applies(self):
        source, adapter, mock_response = self.adapter(backfill=True)
        with patch.object(TnnQaAdapter, "BACKFILL_MAX_PDFS", 1), \
                patch("national.adapters.tnn_qa.pdf_pages", return_value=[TEXT]):
            adapter.fetch(source, None)
        self.assertEqual(downloaded_urls(mock_response), [R6_URL])
        self.assertTrue(any(warning.startswith("TNN QA PDF cap reached")
                            for warning in adapter.warnings))

    def test_backfill_must_be_bool(self):
        with self.assertRaises(ValueError):
            TnnQaAdapter(derived_source(), session=Mock(headers={}),
                         backfill="yes")
        self.assertEqual(TnnQaAdapter.BACKFILL_MAX_PDFS, 8)
        self.assertEqual(TnnQaAdapter.MAX_PDFS, 1)


class NationalSyncTnnQaBackfillTests(unittest.TestCase):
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

    def test_backfill_flag_reaches_adapter(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TNN-QA", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(constructor.call_args.kwargs["backfill"], True)

    def test_daily_run_passes_backfill_false(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TNN-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(constructor.call_args.kwargs["backfill"], False)


if __name__ == "__main__":
    unittest.main()
