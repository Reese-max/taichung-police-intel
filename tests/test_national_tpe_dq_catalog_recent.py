"""Regression tests for refreshing older Taipei written-question catalog rows."""
import copy
import unittest
from datetime import date
from unittest.mock import Mock, patch

from intel_v2 import http_fetch
from national.adapters.tpe_dq_catalog import TpeDqCatalogAdapter, catalog_source, page_url
from national.tcc_dq import dq_catalog_records, list_dq_rows
from tests.test_national_tpe_qa_recent_window import (
    BODIES, EMPTY_PAGE, SOURCES, VIEWER_URL_50, page, row, viewer_html,
)
from tests.test_national_tpe_dq_backfill import NationalSyncTpeDqBackfillTests


class CatalogRecentTests(unittest.TestCase):
    def adapter(self, today=date(2026, 12, 30), backfill=False, bodies=None, failures=None):
        source = catalog_source(copy.deepcopy(SOURCES["N-COUNCIL-TPE"]))
        adapter = TpeDqCatalogAdapter(source, session=Mock(headers={}), today=today, backfill=backfill)
        urls = []
        mapping = BODIES if bodies is None else bodies
        def respond(url, **kwargs):
            urls.append(url)
            if url in (failures or {}):
                raise failures[url]
            return Mock(content=mapping.get(url, EMPTY_PAGE).encode("utf-8"))
        self.enterContext(patch.object(adapter, "response", side_effect=respond))
        return source, adapter, urls

    def test_window_and_stable_id_and_summary(self):
        source, adapter, urls = self.adapter()
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual([url for url in urls if url.startswith(page_url(1))],
                         [page_url(n) for n in range(1, 10)])
        old_row = list_dq_rows(BODIES[page_url(5)])[0]
        old_row["question_pdf_url"] = "https://gaz.tcc.gov.tw/pdf/viewer.html?id=abc"
        expected_id = dq_catalog_records([old_row])[0]["external_id"]
        record = next(r for r in records if r["external_id"] == expected_id)
        self.assertEqual(record["official_url"], "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=999")
        self.assertIn("TPE DQ recent pages 4-9 of 4-63: 6 read, 1 rows, 1 with reply link", adapter.warnings)

    def test_empty_or_failed_viewer_is_not_kept(self):
        for failures in ({VIEWER_URL_50: RuntimeError("failed")}, {}):
            bodies = dict(BODIES, **{VIEWER_URL_50: EMPTY_PAGE})
            source, adapter, _ = self.adapter(bodies=bodies, failures=failures)
            records, _ = adapter.fetch(source, None)
            old_id = dq_catalog_records(list_dq_rows(BODIES[page_url(5)]))[0]["external_id"]
            self.assertNotIn(old_id, [r["external_id"] for r in records])

    def test_duplicate_first_page_wins(self):
        bodies = dict(BODIES)
        bodies[page_url(5)] = bodies[page_url(1)]
        source, adapter, _ = self.adapter(bodies=bodies)
        records, _ = adapter.fetch(source, None)
        first_id = dq_catalog_records(list_dq_rows(bodies[page_url(1)]))[0]["external_id"]
        self.assertEqual([r["external_id"] for r in records].count(first_id), 1)

    def test_page_failures_and_robots(self):
        source, adapter, urls = self.adapter(failures={page_url(5): TimeoutError()})
        adapter.fetch(source, None)
        self.assertIn(page_url(9), urls)
        self.assertIn("TPE DQ recent page 5 fetch failed", adapter.warnings)
        self.assertIn("TPE DQ recent pages 4-9 of 4-63: 5 read, 0 rows, 0 with reply link", adapter.warnings)
        source, adapter, urls = self.adapter(failures={page_url(5): TimeoutError(), page_url(6): RuntimeError()})
        records, _ = adapter.fetch(source, None)
        self.assertNotIn(page_url(7), urls)
        self.assertTrue(records)
        for url in (page_url(5), VIEWER_URL_50):
            source, adapter, _ = self.adapter(failures={url: http_fetch.RobotsDisallowed("blocked")})
            with self.assertRaises(http_fetch.RobotsDisallowed):
                adapter.fetch(source, None)

    def test_no_walk_without_today_backfill_or_with_cursor(self):
        for today, backfill, cursor, expected in ((None, False, None, [1, 2, 3]),
                                                   (date(2026, 12, 30), True, None, [1]),
                                                   (date(2026, 12, 30), False, 4, [4])):
            source, adapter, urls = self.adapter(today=today, backfill=backfill)
            adapter.fetch(source, cursor)
            self.assertEqual([u for u in urls if u.startswith(page_url(1))], [page_url(n) for n in expected])
        with self.assertRaisesRegex(ValueError, "today must be a date"):
            self.adapter(today="2026-12-30")


class SyncTodayTests(NationalSyncTpeDqBackfillTests):
    def test_today_wiring(self):
        base = ["national-sync", "--store", "sqlite::memory:", "--source", "N-COUNCIL-TPE-DQ", "--dry-run"]
        code, constructor = self.invoke(base)
        self.assertEqual(code, 0)
        self.assertIs(type(constructor.call_args.kwargs["today"]), date)
        code, constructor = self.invoke(base + ["--backfill"])
        self.assertEqual(code, 0)
        self.assertNotIn("today", constructor.call_args.kwargs)
