import unittest
from unittest.mock import Mock, patch

import requests

from national.adapters.npa_stats import (STATS_SOURCE_ID, NpaStatsAdapter,
                                         cover_text)
from national.npa_stats import BULLETIN_LIST_URL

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
<a href="/ch/app/data/doc?module=wg057&amp;detailNo=103&amp;type=s">第103號</a>
<a href="/ch/app/data/doc?module=wg057&amp;detailNo=104&amp;type=s">第104號</a>
<a href="/ch/app/data/doc?module=wg057&amp;detailNo=105&amp;type=s">第105號</a>
<a href="/ch/app/folder/592">統計室簡介</a>
</body></html>"""

EMPTY_PAGE = '<html><body><a href="/ch/app/folder/592">x</a></body></html>'

COVER = ("- 1 - 警政統計通報 （115年第 50週） 警政署統計室 115年 12月 9日 "
         "115年1月至10月65歲以上失蹤人口以「失智症走失」占4成最多")


class NpaStatsAdapterTests(unittest.TestCase):
    def adapter(self, page=LIST_PAGE, respond=None):
        adapter = NpaStatsAdapter(SOURCE, session=Mock(headers={}))
        responses = []

        def default_respond(url, *, max_bytes, **kwargs):
            content = (page.encode("utf-8") if url == BULLETIN_LIST_URL
                       else b"%PDF-1")
            response = Mock(content=content)
            responses.append(response)
            return response

        patcher = patch.object(adapter, "response",
                               side_effect=respond or default_respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return adapter, mock_response, responses

    def test_fetch_emits_stats_bulletin_records(self):
        adapter, mock_response, responses = self.adapter()
        with patch.object(NpaStatsAdapter, "MAX_DOCS", 2), \
                patch("national.adapters.npa_stats.cover_text",
                      return_value=COVER):
            records, cursor = adapter.fetch(SOURCE, None)
        self.assertIsNone(cursor)
        calls = mock_response.call_args_list
        self.assertEqual([call.args[0] for call in calls],
                         [BULLETIN_LIST_URL, DOC_URL.format(101),
                          DOC_URL.format(102)])
        self.assertEqual(calls[0].kwargs["max_bytes"],
                         NpaStatsAdapter.PAGE_MAX_BYTES)
        for call in calls[1:]:
            self.assertEqual(call.kwargs["max_bytes"],
                             NpaStatsAdapter.PDF_MAX_BYTES)
        self.assertEqual(len(records), 2)
        first = records[0]
        self.assertEqual(first["kind"], "stats_bulletin")
        self.assertEqual(first["external_id"], "npa-bulletin:101")
        self.assertEqual(first["event_date"], "2026-12-09")
        self.assertEqual(first["official_url"], DOC_URL.format(101))
        self.assertTrue(first["title"].startswith("警政統計通報（115年第50週）："))
        self.assertTrue(any(
            warning.startswith("NPA stats bulletin cap reached: kept 2 of 5")
            for warning in adapter.warnings))
        for response in responses:
            response.close.assert_called_once_with()

    def test_unreadable_pdf_warns_and_skips(self):
        adapter, _, _ = self.adapter()
        with patch("national.adapters.npa_stats.cover_text",
                   side_effect=ValueError("unreadable PDF")):
            records, cursor = adapter.fetch(SOURCE, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertTrue(any("could not read PDF text" in warning
                            for warning in adapter.warnings))

    def test_missing_header_warns_and_skips(self):
        adapter, _, _ = self.adapter()
        with patch("national.adapters.npa_stats.cover_text",
                   return_value="no header here"):
            records, cursor = adapter.fetch(SOURCE, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertTrue(any("no bulletin header" in warning
                            for warning in adapter.warnings))

    def test_download_error_warns_and_continues(self):
        responses = []

        def respond(url, *, max_bytes, **kwargs):
            if "detailNo=101" in url:
                raise requests.ConnectionError()
            content = (LIST_PAGE.encode("utf-8") if url == BULLETIN_LIST_URL
                       else b"%PDF-1")
            response = Mock(content=content)
            responses.append(response)
            return response

        adapter, _, _ = self.adapter(respond=respond)
        with patch.object(NpaStatsAdapter, "MAX_DOCS", 2), \
                patch("national.adapters.npa_stats.cover_text",
                      return_value=COVER):
            records, cursor = adapter.fetch(SOURCE, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["external_id"], "npa-bulletin:102")
        self.assertTrue(any(
            warning.startswith("NPA stats PDF download failed: ")
            and warning.endswith("(ConnectionError)")
            for warning in adapter.warnings))

    def test_empty_list_page_warns(self):
        adapter, mock_response, _ = self.adapter(page=EMPTY_PAGE)
        records, cursor = adapter.fetch(SOURCE, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertIn("NPA stats list page listed no bulletin documents",
                      adapter.warnings)
        mock_response.assert_called_once()

    def test_resume_cursor_is_rejected(self):
        adapter, _, _ = self.adapter()
        with self.assertRaises(ValueError):
            adapter.fetch(SOURCE, "x")

    def test_cover_text_rejects_bad_input(self):
        with self.assertRaises(ValueError):
            cover_text("str")
        with self.assertRaises(ValueError):
            cover_text(b"not a pdf")


if __name__ == "__main__":
    unittest.main()
