"""Tests for the CIB 刑事警察局破案快訊 list adapter."""
import contextlib
from datetime import date
import importlib.util
import io
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

import requests

import intel_v2.http_fetch
import national.loader
from national.adapters.cib_news import (
    CIB_NEWS_SOURCE_ID, CibNewsAdapter, case_news_list_page_url,
    cib_news_source,
)
from national.cib_news import (
    CASE_NEWS_LIST_URL, case_news_record, list_case_news_items,
)

ROOT = Path(__file__).resolve().parents[1]


def serno(i):
    return "%08d-0000-4000-8000-%012d" % (i + 1, i + 1)


def case_news_item(i):
    return ('<li><a href="/ch/app/news/view?module=news&amp;id=1885'
            '&amp;serno={serno}">標題{n}</a>'
            '<span>發布日期：2026-12-{day:02d}</span></li>'
            ).format(serno=serno(i), n=i + 1, day=i + 1)


def list_page(items):
    return "<html><body><ul>" + "".join(items) + "</ul></body></html>"


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_cib_news", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class CibNewsAdapterTests(unittest.TestCase):
    def adapter(self, pages):
        """pages maps each requested URL to an HTML str or an exception."""
        source = cib_news_source()
        adapter = CibNewsAdapter(source, session=Mock(headers={}))

        def respond(url, *, max_bytes, **kwargs):
            result = pages[url]
            if isinstance(result, Exception):
                raise result
            return Mock(content=result.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return adapter, mock_response, source

    def test_list_page_url(self):
        self.assertEqual(case_news_list_page_url(0), CASE_NEWS_LIST_URL)
        self.assertTrue(
            case_news_list_page_url(2).endswith("&page=2&pageSize=15"))
        with self.assertRaises(ValueError):
            case_news_list_page_url(-1)
        with self.assertRaises(ValueError):
            case_news_list_page_url(True)

    def test_single_list_page_request(self):
        items = [case_news_item(0), case_news_item(1), case_news_item(2),
                 case_news_item(0)]
        adapter, mock_response, source = self.adapter(
            {CASE_NEWS_LIST_URL: list_page(items)})
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(
            [call.args[0] for call in mock_response.call_args_list],
            [CASE_NEWS_LIST_URL])
        self.assertEqual(len(records), 3)
        for record in records:
            self.assertEqual(record["kind"], "cib_case_news")
            self.assertTrue(record["external_id"].startswith("cib-news:"))

    def test_stops_when_next_page_has_no_new_ids(self):
        first = list_page([case_news_item(i) for i in range(15)])
        second = list_page([case_news_item(i) for i in range(15)])
        pages = {CASE_NEWS_LIST_URL: first,
                 case_news_list_page_url(1): second}
        adapter, mock_response, source = self.adapter(pages)
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(
            [call.args[0] for call in mock_response.call_args_list],
            [CASE_NEWS_LIST_URL, case_news_list_page_url(1)])
        self.assertEqual(len(records), 15)

    def test_later_page_request_failure_warns(self):
        first = list_page([case_news_item(i) for i in range(15)])
        pages = {CASE_NEWS_LIST_URL: first,
                 case_news_list_page_url(1): requests.ConnectionError()}
        adapter, mock_response, source = self.adapter(pages)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 15)
        self.assertEqual(len(adapter.warnings), 1)
        self.assertTrue(adapter.warnings[0].startswith(
            "CIB case news list page 2 could not be read"))

    def test_empty_page_warns(self):
        adapter, _, source = self.adapter(
            {CASE_NEWS_LIST_URL: "<html><body><p>無資料</p></body></html>"})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertIn("CIB case news list page listed no case news",
                      adapter.warnings)

    def test_cursor_rejected(self):
        source = cib_news_source()
        adapter = CibNewsAdapter(source, session=Mock(headers={}))
        with self.assertRaises(ValueError):
            adapter.fetch(source, "x")


class CibNewsSourceTests(unittest.TestCase):
    def test_returns_fresh_dict_each_call(self):
        first = cib_news_source()
        first["national_source_id"] = "MUTATED"
        first["endpoints"].append("https://evil.example")
        second = cib_news_source()
        self.assertEqual(second["national_source_id"], "N-CIB-CASE-NEWS")
        self.assertEqual(second["endpoints"], [CASE_NEWS_LIST_URL])

    def test_source_runner_and_robots(self):
        source = cib_news_source()
        self.assertEqual(source["runner"], "github-actions")
        self.assertIn(source["robots"]["status"],
                      intel_v2.http_fetch.RobotsPolicy.ALLOWED)
        self.assertGreaterEqual(
            source["min_request_interval_seconds"], 1)

    def test_record_normalizes(self):
        item = list_case_news_items(list_page([case_news_item(0)]))[0]
        row = national.loader.normalize(
            cib_news_source(), case_news_record(item))
        self.assertEqual(row["source_id"], "N-CIB-CASE-NEWS")
        self.assertEqual(row["rights_class"], "METADATA_ONLY")
        self.assertTrue(row["official_url"].startswith(
            "https://www.cib.npa.gov.tw/"))


class NationalSyncCibNewsTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def test_registered_in_sync_cli(self):
        self.assertEqual(
            self.cli.SOURCE_ADAPTERS["N-CIB-CASE-NEWS"], "cib_news")
        self.assertIs(self.cli.ADAPTERS["cib_news"], CibNewsAdapter)

    def test_source_flag_selects_cib_news(self):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS",
                          {"cib_news": constructor}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-CIB-CASE-NEWS", "status": "OK",
                    "exit_code": 0, "warnings": []}) as load_call, \
                patch.dict(self.cli.os.environ,
                           {"NATIONAL_RUNNER": "github-actions"}), \
                patch.object(self.cli.sys, "argv",
                             ["national-sync", "--store", "sqlite::memory:",
                              "--source", "N-CIB-CASE-NEWS", "--dry-run"]), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertEqual(
            constructor.call_args.args[0]["national_source_id"],
            "N-CIB-CASE-NEWS")
        self.assertEqual(set(constructor.call_args.kwargs), {"today"})
        self.assertIs(
            type(constructor.call_args.kwargs["today"]), date)
        load_call.assert_called_once()


if __name__ == "__main__":
    unittest.main()
