"""Tests for the resumable older-page backfill of the Taipei DQ catalog adapter."""
import contextlib
import copy
import importlib.util
import io
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.tpe_dq_catalog import (
    TpeDqCatalogAdapter, catalog_source, page_url)
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

EMPTY_PAGE = "<html></html>"


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_tpe_dq_backfill", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def row(num, date, title, councilor, dept="警政衛生"):
    return (
        f'<li><span class="num">{num}</span><span class="date">{date}</span>'
        f'<span class="dept">{dept}</span>'
        f'<span class="dept">第14屆第6次定期大會</span>'
        f'<a href="/pdf/index/download.html?dataIndex={num}&amp;fromPage=1" title="{title}">'
        f'<span class="taghover">{title}</span></a>'
        f'<div class="readset"><p>摘要文字</p></div>'
        f'<span class="starpage">{councilor}</span></li>'
    )


def page(*rows):
    return "<ul>" + "".join(rows) + "</ul>"


PAGE_1 = page(
    row(1, "115-10-13", "關於萬華分局搜索", "徐 立信"),
    row(2, "115-10-12", "警察勤務人力配置", "王 閔生"),
)
PAGE_2 = page(row(3, "115-10-11", "路口監視器覆蓋率", "陳 重文"))
PAGE_3 = page(
    row(4, "115-10-10", "分局報案受理流程", "林 世宗"),
    row(5, "115-10-09", "派出所勤務規劃", "張 文博"),
)
PAGE_4 = page(row(6, "115-10-08", "交通違規舉發流程", "李 明賢"))


def derived_source():
    return catalog_source(copy.deepcopy(SOURCES["N-COUNCIL-TPE"]))


class TpeDqBackfillTests(unittest.TestCase):
    def adapter(self, pages, backfill):
        source = derived_source()
        adapter = TpeDqCatalogAdapter(
            source, session=Mock(headers={}), backfill=backfill)
        patcher = patch.object(
            adapter, "response",
            side_effect=lambda url, **kw: Mock(content=pages[url].encode("utf-8")))
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    def urls(self, mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def test_backfill_pages_constant(self):
        self.assertEqual(TpeDqCatalogAdapter.BACKFILL_PAGES, 30)

    def test_backfill_first_fetch_walks_page_one(self):
        source, adapter, mock_response = self.adapter(
            {page_url(1): PAGE_1}, backfill=True)
        records, cursor = adapter.fetch(source, None)
        self.assertEqual(self.urls(mock_response), [page_url(1)])
        self.assertEqual([r["title"] for r in records],
                         ["關於萬華分局搜索", "警察勤務人力配置"])
        self.assertEqual(cursor, 2)

    def test_backfill_resume_walks_one_page(self):
        source, adapter, mock_response = self.adapter(
            {page_url(2): PAGE_2}, backfill=True)
        records, cursor = adapter.fetch(source, 2)
        self.assertEqual(self.urls(mock_response), [page_url(2)])
        self.assertEqual([r["title"] for r in records], ["路口監視器覆蓋率"])
        self.assertEqual(cursor, 3)

    def test_backfill_stops_at_backfill_pages(self):
        source, adapter, mock_response = self.adapter(
            {page_url(3): PAGE_3}, backfill=True)
        with patch.object(TpeDqCatalogAdapter, "BACKFILL_PAGES", 3):
            records, cursor = adapter.fetch(source, 3)
        self.assertEqual(self.urls(mock_response), [page_url(3)])
        self.assertEqual(len(records), 2)
        self.assertIsNone(cursor)

    def test_backfill_empty_page_returns_no_cursor(self):
        source, adapter, mock_response = self.adapter(
            {page_url(4): EMPTY_PAGE}, backfill=True)
        records, cursor = adapter.fetch(source, 4)
        self.assertEqual(self.urls(mock_response), [page_url(4)])
        self.assertEqual(records, [])
        self.assertIsNone(cursor)

    def test_daily_run_can_resume_int_cursor(self):
        source, adapter, mock_response = self.adapter(
            {page_url(4): PAGE_4}, backfill=False)
        records, cursor = adapter.fetch(source, 4)
        self.assertEqual(self.urls(mock_response), [page_url(4)])
        self.assertEqual([r["title"] for r in records], ["交通違規舉發流程"])
        self.assertEqual(cursor, 5)

    def test_daily_run_unchanged(self):
        source, adapter, mock_response = self.adapter(
            {page_url(1): PAGE_1, page_url(2): PAGE_2, page_url(3): PAGE_3},
            backfill=False)
        records, cursor = adapter.fetch(source, None)
        self.assertEqual(self.urls(mock_response),
                         [page_url(1), page_url(2), page_url(3)])
        self.assertEqual(len(records), 5)
        self.assertIsNone(cursor)

    def test_invalid_cursors_raise(self):
        for backfill in (True, False):
            source, adapter, _ = self.adapter({page_url(1): PAGE_1}, backfill=backfill)
            for cursor in (1, 0, -1, True, "2", 2.5, 31):
                with self.subTest(backfill=backfill, cursor=cursor), \
                        self.assertRaises(ValueError):
                    adapter.fetch(source, cursor)

    def test_backfill_flag_must_be_bool(self):
        source = derived_source()
        with self.assertRaises(ValueError):
            TpeDqCatalogAdapter(source, session=Mock(headers={}), backfill="yes")


class NationalSyncTpeDqBackfillTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        runner = catalog_source(SOURCES["N-COUNCIL-TPE"])["runner"]
        with patch.object(self.cli, "ADAPTERS", {"tpe_dq": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-COUNCIL-TPE-DQ": "tpe_dq"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-TPE-DQ", "status": "OK",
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
             "N-COUNCIL-TPE-DQ", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(constructor.call_args.kwargs["backfill"], True)

    def test_daily_run_passes_backfill_false(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TPE-DQ", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(constructor.call_args.kwargs["backfill"], False)


if __name__ == "__main__":
    unittest.main()
