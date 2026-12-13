"""Tests for the one-older-list-page-per-day NPA news backfill."""
import unittest
from datetime import date, datetime
from unittest.mock import Mock, patch

import requests

from national.adapters.npa_news import NpaNewsAdapter, news_source
from national.npa_news import NEWS_LIST_URL, news_list_page_url

SERNO_A = "0f8e7c9a-1b2c-4d3e-8f90-123456789abc"
SERNO_B = "a1b2c3d4-e5f6-47a8-b9c0-d1e2f3a4b5c6"
SERNO_C = "3f4e5d6c-7b8a-4901-82a3-b4c5d6e7f8a9"

LIST_PAGE = """<html><body>
<ul class="news-list">
<li><a href="/ch/app/news/view?module=news&amp;id=2139&amp;serno={a}"
       title="刑事局破獲詐騙集團">刑事局破獲詐騙集團</a>
    <span class="date">更新日期：2026-12-09</span></li>
</ul>
<span>頁數 1/10</span> 共有150筆
</body></html>""".format(a=SERNO_A)

BACKFILL_PAGE = """<html><body>
<ul class="news-list">
<li><a href="/ch/app/news/view?module=news&amp;id=2139&amp;serno={b}"
       title="保大校園反毒宣導">保大校園反毒宣導</a>
    <span class="date">更新日期：2026-11-20</span></li>
<li><a href="/ch/app/news/view?module=news&amp;id=2139&amp;serno={c}"
       title="警政署長視察春節疏運">警政署長視察春節疏運</a>
    <span class="date">更新日期：2026-11-19</span></li>
<li><a href="/ch/app/news/view?module=news&amp;id=2139&amp;serno={a}"
       title="刑事局破獲詐騙集團">刑事局破獲詐騙集團</a>
    <span class="date">更新日期：2026-12-09</span></li>
</ul>
<span>頁數 8/10</span> 共有150筆
</body></html>""".format(a=SERNO_A, b=SERNO_B, c=SERNO_C)


class NpaNewsBackfillTests(unittest.TestCase):
    def adapter(self, today=None, first_page=LIST_PAGE,
                backfill_error=None):
        source = news_source()
        adapter = NpaNewsAdapter(source, session=Mock(headers={}),
                                 today=today)

        def respond(url, *, max_bytes, **kwargs):
            if url.startswith(NEWS_LIST_URL + "&page="):
                if backfill_error is not None:
                    raise backfill_error
                return Mock(content=BACKFILL_PAGE.encode("utf-8"))
            return Mock(content=first_page.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return adapter, mock_response, source

    def requested(self, mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def test_backfill_fetches_one_older_list_page(self):
        adapter, mock_response, source = self.adapter(
            today=date.fromordinal(738000))
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(self.requested(mock_response),
                         [NEWS_LIST_URL, news_list_page_url(7)])
        self.assertEqual([record["external_id"] for record in records],
                         ["npa-news:" + SERNO_A, "npa-news:" + SERNO_B,
                          "npa-news:" + SERNO_C])
        self.assertIn("NPA news backfill: list page 8 of 10",
                      adapter.warnings)

    def test_backfill_list_page_rotates_by_day(self):
        adapter, mock_response, source = self.adapter(
            today=date.fromordinal(738001))
        adapter.fetch(source, None)
        self.assertEqual(self.requested(mock_response)[1],
                         news_list_page_url(8))

    def test_backfill_failure_keeps_first_page_records(self):
        adapter, mock_response, source = self.adapter(
            today=date.fromordinal(738000),
            backfill_error=requests.ConnectionError("boom"))
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 1)
        self.assertTrue(any(
            warning.startswith("NPA news backfill list page failed: ")
            for warning in adapter.warnings))

    def test_no_today_never_fetches_backfill_page(self):
        adapter, mock_response, source = self.adapter()
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(self.requested(mock_response), [NEWS_LIST_URL])

    def test_count_not_above_max_pages_never_backfills(self):
        page = LIST_PAGE.replace("頁數 1/10", "頁數 1/3")
        adapter, mock_response, source = self.adapter(
            today=date.fromordinal(738000), first_page=page)
        adapter.fetch(source, None)
        self.assertEqual(self.requested(mock_response), [NEWS_LIST_URL])

    def test_no_page_marker_never_backfills(self):
        page = LIST_PAGE.replace(
            '<span>頁數 1/10</span> 共有150筆', "<p>無分頁</p>")
        adapter, mock_response, source = self.adapter(
            today=date.fromordinal(738000), first_page=page)
        adapter.fetch(source, None)
        self.assertEqual(self.requested(mock_response), [NEWS_LIST_URL])

    def test_today_must_be_a_date(self):
        source = news_source()
        with self.assertRaises(ValueError):
            NpaNewsAdapter(source, session=Mock(headers={}),
                           today="2026-12-13")
        with self.assertRaises(ValueError):
            NpaNewsAdapter(source, session=Mock(headers={}),
                           today=datetime(2026, 12, 13))


if __name__ == "__main__":
    unittest.main()
