"""Tests for the daily rotation mode of the Kaohsiung catalog adapter."""
import contextlib
import copy
from datetime import date
import importlib.util
import io
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.khh_catalog import (
    MUNICIPAL_URL, KhhCatalogAdapter, catalog_source)
from national.store import ROOT
from tests.support.khh_form import FORM

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

WANG_DEAL_URL = ("https://cissearch.kcc.gov.tw/system/municipalquestion/DealData.aspx"
                 "?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E")
D1_URL = ("https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx"
          "?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E"
          "&meetcode=00000000000000000000000000000001")
D2_URL = ("https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx"
          "?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E"
          "&meetcode=00000000000000000000000000000002")
D3_URL = ("https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx"
          "?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E"
          "&meetcode=00000000000000000000000000000003")
D4_URL = ("https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx"
          "?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E"
          "&meetcode=00000000000000000000000000000004")

MUNICIPAL_PAGE = "<html><body>" + FORM + """
<a href="/system/municipalquestion/DealData.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E">王小明</a>
</body></html>"""

WANG_DEAL_PAGE = """<html><body><table>
<tr><td>115/09/23</td><td><a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=00000000000000000000000000000001">公報</a></td></tr>
<tr><td>114/09/23</td><td><a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=00000000000000000000000000000002">公報</a></td></tr>
<tr><td>113/09/23</td><td><a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=00000000000000000000000000000003">公報</a></td></tr>
<tr><td>112/09/23</td><td><a href="/System/BulletinDraft/Default.aspx?councilorfullname=%E7%8E%8B%E5%B0%8F%E6%98%8E&amp;meetcode=00000000000000000000000000000004">公報</a></td></tr>
</table></body></html>"""


def draft_page(filename, date_text):
    return ("<html><body><table><tr><td>警消衛環</td><td>" + date_text + "</td>"
            '<td><a href="/Common/FileDownload.ashx?path=/Upload/Attachment/BulletinDraft/'
            + filename + '">質詢答復譯文稿</a></td></tr></table></body></html>')


PAGES = {
    MUNICIPAL_URL: MUNICIPAL_PAGE,
    WANG_DEAL_URL: WANG_DEAL_PAGE,
    D1_URL: draft_page("d1.pdf", "115/09/23"),
    D2_URL: draft_page("d2.pdf", "114/09/23"),
    D3_URL: draft_page("d3.pdf", "113/09/23"),
    D4_URL: draft_page("d4.pdf", "112/09/23"),
}


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_khh_catalog_rotation", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class KhhCatalogRotationTests(unittest.TestCase):
    def adapter(self, today=None):
        source = catalog_source(copy.deepcopy(SOURCES["N-COUNCIL-KHH"]))
        adapter = KhhCatalogAdapter(source, session=Mock(headers={}), today=today)

        def fake(url, max_bytes, **post):
            return Mock(content=PAGES[url].encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=fake)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    def fetch(self, source, adapter, max_draft_pages=1):
        with patch.object(KhhCatalogAdapter, "MAX_DRAFT_PAGES", max_draft_pages), \
                patch.object(KhhCatalogAdapter, "ROTATION_DRAFT_PAGES", 1):
            return adapter.fetch(source, None)

    def requested(self, mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def test_rotation_first_window(self):
        source, adapter, mock_response = self.adapter(today=date.fromordinal(300))
        records, cursor = self.fetch(source, adapter)
        self.assertIsNone(cursor)
        self.assertEqual(self.requested(mock_response),
                         [MUNICIPAL_URL, MUNICIPAL_URL, WANG_DEAL_URL, D1_URL, D2_URL])
        self.assertEqual(len(records), 2)
        self.assertEqual(adapter.warnings,
                         ["KHH catalog draft page cap reached: kept 2 of 4 "
                          "(rotation window 1 of 3)"])

    def test_rotation_second_window(self):
        source, adapter, mock_response = self.adapter(today=date.fromordinal(301))
        self.fetch(source, adapter)
        self.assertEqual(self.requested(mock_response)[3:], [D1_URL, D3_URL])

    def test_rotation_last_window(self):
        source, adapter, mock_response = self.adapter(today=date.fromordinal(302))
        self.fetch(source, adapter)
        self.assertEqual(self.requested(mock_response)[3:], [D1_URL, D4_URL])
        self.assertTrue(any(
            warning.startswith("KHH catalog draft page cap reached")
            and warning.endswith("(rotation window 3 of 3)")
            for warning in adapter.warnings))

    def test_no_today_keeps_newest_only(self):
        source, adapter, mock_response = self.adapter()
        self.fetch(source, adapter)
        self.assertEqual(self.requested(mock_response),
                         [MUNICIPAL_URL, MUNICIPAL_URL, WANG_DEAL_URL, D1_URL])
        self.assertFalse(any(
            warning.startswith("KHH catalog draft page cap reached")
            for warning in adapter.warnings))

    def test_all_pages_under_cap_adds_no_warning(self):
        source, adapter, mock_response = self.adapter(today=date.fromordinal(300))
        self.fetch(source, adapter, max_draft_pages=4)
        self.assertEqual(self.requested(mock_response)[3:],
                         [D1_URL, D2_URL, D3_URL, D4_URL])
        self.assertFalse(any(
            warning.startswith("KHH catalog draft page cap reached")
            for warning in adapter.warnings))

    def test_today_must_be_date(self):
        source = catalog_source(copy.deepcopy(SOURCES["N-COUNCIL-KHH"]))
        with self.assertRaises(ValueError):
            KhhCatalogAdapter(source, session=Mock(headers={}),
                              today="2026-12-09")
        self.assertEqual(KhhCatalogAdapter.ROTATION_DRAFT_PAGES, 60)


class NationalSyncKhhCatalogRotationTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        runner = catalog_source(SOURCES["N-COUNCIL-KHH"])["runner"]
        with patch.object(self.cli, "ADAPTERS", {"khh_cat": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-COUNCIL-KHH-CAT": "khh_cat"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-KHH-CAT", "status": "OK",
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
             "N-COUNCIL-KHH-CAT", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(type(constructor.call_args.kwargs["today"]), date)


if __name__ == "__main__":
    unittest.main()
