"""Tests for the code-defined N-NPA-NEWS source in the daily national sync."""
import contextlib
from datetime import date
import importlib.util
import io
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

import intel_v2.http_fetch
import national.loader
from national.adapters.npa_news import NpaNewsAdapter, news_source
from national.npa_news import NEWS_LIST_URL, news_record

ROOT = Path(__file__).resolve().parents[1]

SERNO_A = "0f8e7c9a-1b2c-4d3e-8f90-123456789abc"
SERNO_B = "a1b2c3d4-e5f6-47a8-b9c0-d1e2f3a4b5c6"
NEWS_URL_A = "https://www.npa.gov.tw/ch/app/news/view?module=news&id=2139&serno=" + SERNO_A
NEWS_URL_B = "https://www.npa.gov.tw/ch/app/news/view?module=news&id=2139&serno=" + SERNO_B

LIST_PAGE = """
<html><body>
<ul class="news-list">
<li><a href="/ch/app/news/view?module=news&amp;id=2139&amp;serno=0f8e7c9a-1b2c-4d3e-8f90-123456789abc"
       title="刑事局破獲詐騙集團">刑事局破獲詐騙集團</a>
    <span class="date">更新日期：2026-12-09</span></li>
<li><a href="/ch/app/news/view?module=news&amp;id=2139&amp;serno=a1b2c3d4-e5f6-47a8-b9c0-d1e2f3a4b5c6"
       title="保大校園反毒宣導">保大校園反毒宣導</a>
    <span class="date">更新日期：2026-12-04</span></li>
<li><a href="/ch/app/news/view?module=news&amp;id=2139&amp;serno=0f8e7c9a-1b2c-4d3e-8f90-123456789abc">更多</a></li>
</ul>
<a href="/ch/index">回首頁</a>
</body></html>
"""


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_npa_news", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncNpaNewsTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()
        self.source = news_source()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"npa_news": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS", {"N-NPA-NEWS": "npa_news"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-NPA-NEWS", "status": "OK",
                    "exit_code": 0, "warnings": []}) as load_call, \
                patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": "github-actions"}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor, load_call

    def fetch_page(self, page_html):
        adapter = NpaNewsAdapter(self.source, session=Mock(headers={}))
        response = Mock()
        response.content = page_html.encode("utf-8")
        with patch.object(adapter, "response", return_value=response) as request:
            records, cursor = adapter.fetch(self.source, None)
        return adapter, request, response, records, cursor

    def test_news_source_row(self):
        source = news_source()
        self.assertEqual(source["national_source_id"], "N-NPA-NEWS")
        self.assertEqual(source["runner"], "github-actions")
        self.assertEqual(source["rights_class"], "METADATA_ONLY")
        self.assertEqual(source["allowed_hosts"], ["https://www.npa.gov.tw"])
        self.assertEqual(source["endpoints"], [NEWS_LIST_URL])
        self.assertIn(source["robots"]["status"], intel_v2.http_fetch.RobotsPolicy.ALLOWED)
        self.assertGreaterEqual(source["min_request_interval_seconds"], 1)
        self.assertEqual(source["scope"]["refresh_days"], 1)
        mutated = news_source()
        mutated["allowed_hosts"].append("x")
        self.assertEqual(news_source()["allowed_hosts"], ["https://www.npa.gov.tw"])

    def test_record_normalizes(self):
        record = news_record(
            {"serno": SERNO_A, "title": "刑事局破獲詐騙集團",
             "published": "2026-12-09", "url": NEWS_URL_A})
        row = national.loader.normalize(news_source(), record)
        self.assertEqual(row["source_id"], "N-NPA-NEWS")
        self.assertEqual(row["kind"], "police_press_release")
        self.assertEqual(row["jurisdiction"], "內政部警政署")
        self.assertEqual(row["authority"], "內政部警政署")
        self.assertEqual(row["event_date"], "2026-12-09")
        self.assertEqual(row["rights_class"], "METADATA_ONLY")

    def test_fetch_parses_list_page(self):
        adapter, request, response, records, cursor = self.fetch_page(LIST_PAGE)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 2)
        self.assertEqual([record["kind"] for record in records],
                         ["police_press_release", "police_press_release"])
        self.assertEqual(records[0]["title"], "刑事局破獲詐騙集團")
        self.assertEqual(records[0]["event_date"], "2026-12-09")
        self.assertEqual(records[0]["official_url"], NEWS_URL_A)
        self.assertEqual(records[1]["title"], "保大校園反毒宣導")
        self.assertEqual(records[1]["event_date"], "2026-12-04")
        self.assertEqual(records[1]["official_url"], NEWS_URL_B)
        request.assert_called_once()
        self.assertEqual(request.call_args.args[0], NEWS_LIST_URL)
        response.close.assert_called_once()

    def test_fetch_empty_list_warns(self):
        adapter, _request, _response, records, cursor = self.fetch_page(
            '<html><body><a href="/ch/index">回首頁</a></body></html>')
        self.assertEqual(records, [])
        self.assertIsNone(cursor)
        self.assertEqual(adapter.warnings,
                         ["NPA news list page listed no press releases"])

    def test_fetch_rejects_cursor(self):
        adapter = NpaNewsAdapter(self.source, session=Mock(headers={}))
        with self.assertRaises(ValueError):
            adapter.fetch(self.source, "x")

    def test_registered_in_sync_cli(self):
        self.assertEqual(self.cli.SOURCE_ADAPTERS["N-NPA-NEWS"], "npa_news")
        self.assertIs(self.cli.ADAPTERS["npa_news"], NpaNewsAdapter)

    def test_source_flag_selects_npa_news(self):
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-NPA-NEWS", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertEqual(constructor.call_args.args[0]["national_source_id"], "N-NPA-NEWS")
        self.assertEqual(set(constructor.call_args.kwargs), {"today"})
        self.assertIs(type(constructor.call_args.kwargs["today"]), date)
        load_call.assert_called_once()


if __name__ == "__main__":
    unittest.main()
