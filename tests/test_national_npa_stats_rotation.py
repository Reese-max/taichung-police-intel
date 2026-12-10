import unittest
from datetime import date, datetime
from unittest.mock import Mock, patch

from national.adapters.npa_stats import NpaStatsAdapter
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
</body></html>"""

COVER = ("- 1 - 警政統計通報 （115年第 50週） 警政署統計室 115年 12月 9日 "
         "115年1月至10月65歲以上失蹤人口以「失智症走失」占4成最多")


class NpaStatsRotationTests(unittest.TestCase):
    def adapter(self, today=None):
        adapter = NpaStatsAdapter(SOURCE, session=Mock(headers={}), today=today)

        def respond(url, *, max_bytes, **kwargs):
            content = (LIST_PAGE.encode("utf-8") if url == BULLETIN_LIST_URL
                       else b"%PDF-1")
            return Mock(content=content)

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return adapter, mock_response

    def fetch(self, adapter, **patches):
        with patch("national.adapters.npa_stats.cover_text",
                   return_value=COVER):
            return adapter.fetch(SOURCE, None)

    def test_rotation_window_one_picks_older_docs(self):
        adapter, mock_response = self.adapter(today=date.fromordinal(738000))
        with patch.object(NpaStatsAdapter, "MAX_DOCS", 2), \
                patch.object(NpaStatsAdapter, "ROTATION_DOCS", 2), \
                patch("national.adapters.npa_stats.cover_text",
                      return_value=COVER):
            records, cursor = adapter.fetch(SOURCE, None)
        self.assertIsNone(cursor)
        calls = mock_response.call_args_list
        self.assertEqual([call.args[0] for call in calls],
                         [BULLETIN_LIST_URL, DOC_URL.format(101),
                          DOC_URL.format(102), DOC_URL.format(103),
                          DOC_URL.format(104)])
        self.assertEqual(len(records), 4)
        self.assertIn(
            "NPA stats bulletin cap reached: kept 4 of 5 "
            "(rotation window 1 of 2)",
            adapter.warnings)

    def test_rotation_window_two_picks_tail_docs(self):
        adapter, mock_response = self.adapter(today=date.fromordinal(738001))
        with patch.object(NpaStatsAdapter, "MAX_DOCS", 2), \
                patch.object(NpaStatsAdapter, "ROTATION_DOCS", 2), \
                patch("national.adapters.npa_stats.cover_text",
                      return_value=COVER):
            records, cursor = adapter.fetch(SOURCE, None)
        self.assertIsNone(cursor)
        calls = mock_response.call_args_list
        self.assertEqual([call.args[0] for call in calls],
                         [BULLETIN_LIST_URL, DOC_URL.format(101),
                          DOC_URL.format(102), DOC_URL.format(105)])
        self.assertEqual(len(records), 3)
        self.assertIn(
            "NPA stats bulletin cap reached: kept 3 of 5 "
            "(rotation window 2 of 2)",
            adapter.warnings)

    def test_rotation_window_covering_all_older_warns_nothing(self):
        adapter, mock_response = self.adapter(today=date.fromordinal(738000))
        with patch.object(NpaStatsAdapter, "MAX_DOCS", 2), \
                patch.object(NpaStatsAdapter, "ROTATION_DOCS", 3), \
                patch("national.adapters.npa_stats.cover_text",
                      return_value=COVER):
            records, cursor = adapter.fetch(SOURCE, None)
        self.assertIsNone(cursor)
        calls = mock_response.call_args_list
        self.assertEqual([call.args[0] for call in calls],
                         [BULLETIN_LIST_URL, DOC_URL.format(101),
                          DOC_URL.format(102), DOC_URL.format(103),
                          DOC_URL.format(104), DOC_URL.format(105)])
        self.assertEqual(len(records), 5)
        self.assertFalse(any(
            warning.startswith("NPA stats bulletin cap reached")
            for warning in adapter.warnings))

    def test_no_today_keeps_newest_cap(self):
        adapter, mock_response = self.adapter()
        with patch.object(NpaStatsAdapter, "MAX_DOCS", 2), \
                patch("national.adapters.npa_stats.cover_text",
                      return_value=COVER):
            records, cursor = adapter.fetch(SOURCE, None)
        self.assertIsNone(cursor)
        calls = mock_response.call_args_list
        self.assertEqual([call.args[0] for call in calls],
                         [BULLETIN_LIST_URL, DOC_URL.format(101),
                          DOC_URL.format(102)])
        self.assertEqual(len(records), 2)
        self.assertTrue(any(
            warning.startswith("NPA stats bulletin cap reached: kept 2 of 5")
            for warning in adapter.warnings))
        self.assertFalse(any("rotation" in warning
                             for warning in adapter.warnings))

    def test_today_rejects_non_date(self):
        with self.assertRaises(ValueError):
            NpaStatsAdapter(SOURCE, session=Mock(headers={}),
                            today="2026-12-10")
        with self.assertRaises(ValueError):
            NpaStatsAdapter(SOURCE, session=Mock(headers={}),
                            today=datetime(2026, 12, 10))

    def test_default_constants(self):
        self.assertEqual(NpaStatsAdapter.MAX_DOCS, 4)
        self.assertEqual(NpaStatsAdapter.ROTATION_DOCS, 2)


if __name__ == "__main__":
    unittest.main()
