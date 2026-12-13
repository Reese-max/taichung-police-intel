import unittest
from datetime import date
from unittest.mock import Mock, patch

import requests

from national.adapters.npa_stats import NpaStatsAdapter
from national.npa_stats import (BULLETIN_LIST_URL, bulletin_list_page_url,
                                list_page_count)

SOURCE = {"national_source_id": "N-NPA-STATS",
          "allowed_hosts": ["https://www.npa.gov.tw"],
          "robots": {"status": "HTML_NOT_ROBOTS"},
          "documented_open_api": False,
          "status": "ACTIVE",
          "min_request_interval_seconds": 1}

DOC_URL = ("https://www.npa.gov.tw/ch/app/data/doc"
           "?module=wg057&detailNo={}&type=s")

LIST_PAGE = """<html><body>
<a href="/ch/app/data/doc?module=wg057&amp;detailNo=101&amp;type=s">第101號</a>
<a href="/ch/app/data/doc?module=wg057&amp;detailNo=102&amp;type=s">第102號</a>
<span>頁數 1/4</span> 共有51筆
</body></html>"""

BACKFILL_PAGE = """<html><body>
<a href="/ch/app/data/doc?module=wg057&amp;detailNo=201&amp;type=s">第201號</a>
<a href="/ch/app/data/doc?module=wg057&amp;detailNo=202&amp;type=s">第202號</a>
<a href="/ch/app/data/doc?module=wg057&amp;detailNo=203&amp;type=s">第203號</a>
<a href="/ch/app/data/doc?module=wg057&amp;detailNo=204&amp;type=s">第204號</a>
<a href="/ch/app/data/doc?module=wg057&amp;detailNo=205&amp;type=s">第205號</a>
<span>頁數 2/4</span> 共有51筆
</body></html>"""

COVER = ("- 1 - 警政統計通報 （115年第 50週） 警政署統計室 115年 12月 9日 "
         "115年1月至10月65歲以上失蹤人口以「失智症走失」占4成最多")


class NpaStatsBackfillTests(unittest.TestCase):
    def adapter(self, today=None, backfill_page=BACKFILL_PAGE,
                backfill_error=None):
        adapter = NpaStatsAdapter(SOURCE, session=Mock(headers={}), today=today)

        def respond(url, *, max_bytes, **kwargs):
            if url.startswith(BULLETIN_LIST_URL + "&page="):
                if backfill_error is not None:
                    raise backfill_error
                return Mock(content=backfill_page.encode("utf-8"))
            content = (LIST_PAGE.encode("utf-8") if url == BULLETIN_LIST_URL
                       else b"%PDF-1")
            return Mock(content=content)

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return adapter, mock_response

    def fetch(self, adapter):
        with patch.object(NpaStatsAdapter, "MAX_DOCS", 2), \
                patch.object(NpaStatsAdapter, "ROTATION_DOCS", 2), \
                patch("national.adapters.npa_stats.cover_text",
                      return_value=COVER):
            return adapter.fetch(SOURCE, None)

    def test_list_page_count(self):
        self.assertEqual(
            list_page_count("<span>頁數 1/4</span> 共有51筆"), 4)
        self.assertEqual(
            list_page_count("頁數 <b>1</b> / <b>4</b>"), 4)
        self.assertEqual(list_page_count("共有 51 筆"), 4)
        self.assertIsNone(list_page_count("<p>沒有分頁</p>"))
        with self.assertRaises(ValueError):
            list_page_count(None)

    def test_bulletin_list_page_url(self):
        self.assertEqual(
            bulletin_list_page_url(1),
            "https://www.npa.gov.tw/ch/app/data/list"
            "?module=wg057&id=2218&page=1&pageSize=15")
        for bad in (0, -1, True, "1"):
            with self.assertRaises(ValueError):
                bulletin_list_page_url(bad)

    def test_backfill_fetches_one_older_list_page(self):
        adapter, mock_response = self.adapter(today=date.fromordinal(738000))
        records, cursor = self.fetch(adapter)
        self.assertIsNone(cursor)
        calls = mock_response.call_args_list
        self.assertEqual([call.args[0] for call in calls],
                         [BULLETIN_LIST_URL, bulletin_list_page_url(1),
                          DOC_URL.format(101), DOC_URL.format(102),
                          DOC_URL.format(201), DOC_URL.format(202)])
        self.assertEqual(len(records), 4)
        self.assertIn(
            "NPA stats backfill: list page 2 of 4 (window 1 of 3)",
            adapter.warnings)

    def test_backfill_list_page_rotates_by_day(self):
        adapter, mock_response = self.adapter(today=date.fromordinal(738001))
        self.fetch(adapter)
        calls = mock_response.call_args_list
        self.assertEqual(calls[1].args[0], bulletin_list_page_url(2))

    def test_backfill_failure_keeps_first_page_records(self):
        adapter, mock_response = self.adapter(
            today=date.fromordinal(738000),
            backfill_error=requests.ConnectionError("boom"))
        records, cursor = self.fetch(adapter)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 2)
        self.assertTrue(any(
            warning.startswith("NPA stats backfill list page failed: ")
            for warning in adapter.warnings))

    def test_no_today_never_fetches_backfill_page(self):
        adapter, mock_response = self.adapter()
        records, cursor = self.fetch(adapter)
        self.assertIsNone(cursor)
        urls = [call.args[0] for call in mock_response.call_args_list]
        self.assertFalse(any(
            url.startswith(BULLETIN_LIST_URL + "&page=") for url in urls))

    def test_backfill_doc_on_first_page_downloaded_once(self):
        overlap_page = """<html><body>
<a href="/ch/app/data/doc?module=wg057&amp;detailNo=102&amp;type=s">第102號</a>
<a href="/ch/app/data/doc?module=wg057&amp;detailNo=201&amp;type=s">第201號</a>
<span>頁數 2/4</span> 共有51筆
</body></html>"""
        adapter, mock_response = self.adapter(
            today=date.fromordinal(738000), backfill_page=overlap_page)
        records, cursor = self.fetch(adapter)
        self.assertIsNone(cursor)
        urls = [call.args[0] for call in mock_response.call_args_list]
        self.assertEqual(urls.count(DOC_URL.format(102)), 1)
        self.assertEqual(urls,
                         [BULLETIN_LIST_URL, bulletin_list_page_url(1),
                          DOC_URL.format(101), DOC_URL.format(102),
                          DOC_URL.format(201)])
        self.assertEqual(len(records), 3)


if __name__ == "__main__":
    unittest.main()
