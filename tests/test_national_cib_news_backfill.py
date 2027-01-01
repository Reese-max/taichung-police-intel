"""Tests for the one-window-of-older-list-pages-per-day CIB case news backfill."""
import contextlib
from datetime import date, datetime
import importlib.util
import io
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

import requests

import intel_v2.http_fetch
from national.adapters.cib_news import (
    CibNewsAdapter, case_news_list_page_url, cib_news_source,
)
from national.cib_news import CASE_NEWS_LIST_URL

ROOT = Path(__file__).resolve().parents[1]
MARKER = "頁數 1/52 共有770筆"


def serno(n):
    return "%08d-0000-4000-8000-%012d" % (n + 1, n + 1)


def entry(n):
    return ('<li><a href="/ch/app/news/view?module=news&amp;id=1885'
            '&amp;serno={serno}">標題{n}</a>'
            '<span>發布日期：115-12-24</span></li>'
            ).format(serno=serno(n), n=n + 1)


def list_page(page, marker=""):
    items = "".join(entry(page * 15 + i) for i in range(15))
    return ("<html><body><ul>" + items + "</ul>" + marker
            + "</body></html>")


def pages_dict(count=52, marker=MARKER):
    """Map every list URL of a count-page list to a 15-entry page."""
    return {case_news_list_page_url(page):
            list_page(page, marker=marker if page == 0 else "")
            for page in range(count)}


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_cib_news_backfill", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class CibNewsBackfillTests(unittest.TestCase):
    def adapter(self, pages, today=date.fromordinal(740000)):
        """pages maps each requested URL to an HTML str or an exception."""
        source = cib_news_source()
        adapter = CibNewsAdapter(source, session=Mock(headers={}),
                                 today=today)

        def respond(url, *, max_bytes, **kwargs):
            result = pages[url]
            if isinstance(result, Exception):
                raise result
            return Mock(content=result.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return adapter, mock_response, source

    def requested(self, mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def test_backfill_reads_first_window_of_older_pages(self):
        adapter, mock_response, source = self.adapter(pages_dict())
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(
            self.requested(mock_response),
            [case_news_list_page_url(page) for page in range(8)])
        self.assertEqual(len(records), 120)
        self.assertEqual(
            len({record["external_id"] for record in records}), 120)
        self.assertIn("CIB case news backfill: list pages 4-8 of 52",
                      adapter.warnings)

    def test_backfill_window_rotates_by_day(self):
        adapter, mock_response, source = self.adapter(
            pages_dict(), today=date.fromordinal(740001))
        adapter.fetch(source, None)
        self.assertEqual(
            self.requested(mock_response)[3:],
            [case_news_list_page_url(page) for page in range(8, 13)])

    def test_backfill_last_window_is_shorter(self):
        adapter, mock_response, source = self.adapter(
            pages_dict(), today=date.fromordinal(740009))
        adapter.fetch(source, None)
        self.assertEqual(
            self.requested(mock_response)[3:],
            [case_news_list_page_url(page) for page in range(48, 52)])

    def test_ten_days_cover_every_older_page_once(self):
        requested = []
        for i in range(10):
            adapter, mock_response, source = self.adapter(
                pages_dict(), today=date.fromordinal(740000 + i))
            adapter.fetch(source, None)
            requested.extend(self.requested(mock_response)[3:])
        self.assertEqual(
            sorted(requested),
            sorted(case_news_list_page_url(page)
                   for page in range(3, 52)))

    def test_count_just_above_max_pages_reads_only_page_3(self):
        pages = pages_dict(count=4, marker="頁數 1/4")
        adapter, mock_response, source = self.adapter(pages)
        adapter.fetch(source, None)
        self.assertEqual(
            self.requested(mock_response)[3:],
            [case_news_list_page_url(3)])

    def test_count_not_above_max_pages_never_backfills(self):
        pages = pages_dict(count=3, marker="頁數 1/3")
        adapter, mock_response, source = self.adapter(pages)
        adapter.fetch(source, None)
        self.assertEqual(
            self.requested(mock_response),
            [case_news_list_page_url(page) for page in range(3)])

    def test_no_page_marker_never_backfills(self):
        pages = pages_dict(marker="<p>無分頁</p>")
        adapter, mock_response, source = self.adapter(pages)
        adapter.fetch(source, None)
        self.assertEqual(
            self.requested(mock_response),
            [case_news_list_page_url(page) for page in range(3)])

    def test_total_entries_marker_alone_enables_backfill(self):
        pages = pages_dict(marker="共有770筆")
        adapter, mock_response, source = self.adapter(pages)
        adapter.fetch(source, None)
        self.assertEqual(
            self.requested(mock_response)[3:],
            [case_news_list_page_url(page) for page in range(3, 8)])

    def test_entry_seen_on_first_page_is_not_stored_twice(self):
        pages = pages_dict()
        old = list_page(3).replace(serno(45), serno(0), 1)
        pages[case_news_list_page_url(3)] = old
        adapter, mock_response, source = self.adapter(pages)
        records, _ = adapter.fetch(source, None)
        ids = [record["external_id"] for record in records]
        self.assertEqual(len(ids), 119)
        self.assertEqual(ids.count("cib-news:" + serno(0)), 1)

    def test_backfill_failure_keeps_collected_records(self):
        pages = pages_dict()
        pages[case_news_list_page_url(4)] = requests.ConnectionError(
            "boom")
        adapter, mock_response, source = self.adapter(pages)
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 60)
        self.assertIn(
            "CIB case news backfill list page failed: "
            + case_news_list_page_url(4) + " (ConnectionError)",
            adapter.warnings)
        self.assertEqual(
            self.requested(mock_response)[3:],
            [case_news_list_page_url(3), case_news_list_page_url(4)])

    def test_robots_disallowed_on_older_page_propagates(self):
        pages = pages_dict()
        pages[case_news_list_page_url(3)] = (
            intel_v2.http_fetch.RobotsDisallowed("robots"))
        adapter, mock_response, source = self.adapter(pages)
        with self.assertRaises(intel_v2.http_fetch.RobotsDisallowed):
            adapter.fetch(source, None)

    def test_older_page_without_entries_ends_window(self):
        pages = pages_dict()
        pages[case_news_list_page_url(4)] = (
            "<html><body><p>無資料</p></body></html>")
        adapter, mock_response, source = self.adapter(pages)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 60)
        self.assertIn(
            "CIB case news backfill list page listed no case news: "
            + case_news_list_page_url(4), adapter.warnings)
        self.assertEqual(
            self.requested(mock_response)[3:],
            [case_news_list_page_url(3), case_news_list_page_url(4)])

    def test_first_page_without_entries_never_backfills(self):
        pages = pages_dict()
        pages[CASE_NEWS_LIST_URL] = (
            "<html><body><p>無資料</p>" + MARKER + "</body></html>")
        adapter, mock_response, source = self.adapter(pages)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertEqual(self.requested(mock_response),
                         [CASE_NEWS_LIST_URL])

    def test_no_today_never_fetches_older_pages(self):
        adapter, mock_response, source = self.adapter(
            pages_dict(), today=None)
        adapter.fetch(source, None)
        self.assertEqual(
            self.requested(mock_response),
            [case_news_list_page_url(page) for page in range(3)])

    def test_today_must_be_a_date(self):
        source = cib_news_source()
        with self.assertRaises(ValueError):
            CibNewsAdapter(source, session=Mock(headers={}),
                           today="2027-01-01")
        with self.assertRaises(ValueError):
            CibNewsAdapter(source, session=Mock(headers={}),
                           today=datetime(2027, 1, 1))


class NationalSyncCibNewsBackfillTests(unittest.TestCase):
    def test_sync_passes_today_to_cib_news(self):
        cli = load_cli()
        constructor = Mock(return_value=Mock())
        with patch.object(cli, "ADAPTERS",
                          {"cib_news": constructor}), \
                patch.object(cli, "load", return_value={
                    "source_id": "N-CIB-CASE-NEWS", "status": "OK",
                    "exit_code": 0, "warnings": []}), \
                patch.dict(cli.os.environ,
                           {"NATIONAL_RUNNER": "github-actions"}), \
                patch.object(cli.sys, "argv",
                             ["national-sync", "--store", "sqlite::memory:",
                              "--source", "N-CIB-CASE-NEWS", "--dry-run"]), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = cli.main()
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertEqual(set(constructor.call_args.kwargs), {"today"})
        self.assertIs(
            type(constructor.call_args.kwargs["today"]), date)


if __name__ == "__main__":
    unittest.main()
