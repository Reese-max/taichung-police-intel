"""Tests for the deep daily rotation range (pages 4..120) in Taipei QA syncs."""
import copy
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch

from national.adapters.tpe_dq_catalog import page_url
from national.adapters.tpe_dq_qa import TpeDqQaAdapter, qa_source
from national.store import ROOT

REGISTRY = json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))
TPE = next(s for s in REGISTRY["sources"]
           if s["national_source_id"] == "N-COUNCIL-TPE")


class TpeDqQaDeepRotationTests(unittest.TestCase):
    def adapter(self, today=None, backfill=False):
        source = qa_source(copy.deepcopy(TPE))
        adapter = TpeDqQaAdapter(
            source, session=Mock(headers={}), backfill=backfill, today=today)
        urls = []

        def respond(url, **kw):
            urls.append(url)
            return Mock(content=b"<html></html>")

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, urls

    def test_rotation_bounds(self):
        self.assertEqual(TpeDqQaAdapter.ROTATION_LAST_PAGE, 120)
        self.assertEqual(TpeDqQaAdapter.BACKFILL_PAGES, 30)

    def test_rotation_reaches_page_120(self):
        source, adapter, urls = self.adapter(
            today=date.fromordinal(117 * 6000 + 116))
        records, cursor = adapter.fetch(source, None)
        self.assertIn(page_url(120), urls)
        self.assertNotIn(page_url(4), urls)
        self.assertIsNone(cursor)
        self.assertTrue(any(
            warning.startswith("TPE QA rotation page 120 of 120")
            for warning in adapter.warnings))

    def test_rotation_goes_beyond_old_page_30_limit(self):
        source, adapter, urls = self.adapter(
            today=date.fromordinal(117 * 6000 + 27))
        adapter.fetch(source, None)
        self.assertIn(page_url(31), urls)

    def test_no_rotation_without_today(self):
        source, adapter, urls = self.adapter(today=None)
        adapter.fetch(source, None)
        for page in range(4, 121):
            self.assertNotIn(page_url(page), urls)

    def test_cursor_beyond_backfill_pages_still_invalid(self):
        for backfill in (True, False):
            with self.subTest(backfill=backfill):
                source, adapter, _ = self.adapter(backfill=backfill)
                with self.assertRaises(ValueError):
                    adapter.fetch(source, 31)


if __name__ == "__main__":
    unittest.main()
