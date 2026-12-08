"""Tests for the resumable one-year backfill of the Taichung council_qa adapter."""
import contextlib
import copy
import importlib.util
import io
import json
from datetime import date
from pathlib import Path
import unittest
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

from national.adapters.txg_qa import TxgQaAdapter
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

EMPTY_LIST = {"success": True, "data": {"pageNumber": 1, "pageSize": 1000,
                                        "totalCount": 0, "totalPages": 0, "data": []}}


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_txg_qa_backfill", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def window(urls):
    query = parse_qs(urlsplit(urls[0]).query)
    return query["dateStart"][0], query["dateEnd"][0]


class TxgQaBackfillTests(unittest.TestCase):
    def adapter(self, backfill):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        adapter = TxgQaAdapter(source, session=Mock(headers={}),
                               today=date(2026, 8, 10), lookback_days=30,
                               backfill=backfill)
        urls = []

        def fake(url, max_bytes):
            urls.append(url)
            return copy.deepcopy(EMPTY_LIST)

        patcher = patch.object(adapter, "request", side_effect=fake)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, urls

    def test_backfill_first_window_returns_previous_day_cursor(self):
        source, adapter, urls = self.adapter(backfill=True)
        _, cursor = adapter.fetch(source, None)
        self.assertEqual(window(urls), ("2026-07-11", "2026-08-10"))
        self.assertEqual(cursor, "2026-07-10")

    def test_backfill_second_window_walks_back(self):
        source, adapter, urls = self.adapter(backfill=True)
        _, cursor = adapter.fetch(source, "2026-07-10")
        self.assertEqual(window(urls), ("2026-06-10", "2026-07-10"))
        self.assertEqual(cursor, "2026-06-09")

    def test_daily_run_keeps_null_cursor(self):
        source, adapter, _ = self.adapter(backfill=False)
        _, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)

    def test_daily_run_can_resume_string_cursor(self):
        source, adapter, urls = self.adapter(backfill=False)
        _, cursor = adapter.fetch(source, "2026-07-10")
        self.assertEqual(window(urls), ("2026-06-10", "2026-07-10"))
        self.assertEqual(cursor, "2026-06-09")

    def test_backfill_stops_at_backfill_days(self):
        source, adapter, _ = self.adapter(backfill=True)
        with patch.object(TxgQaAdapter, "BACKFILL_DAYS", 40):
            _, cursor = adapter.fetch(source, "2026-07-10")
        self.assertIsNone(cursor)
        source, adapter, _ = self.adapter(backfill=True)
        with patch.object(TxgQaAdapter, "BACKFILL_DAYS", 20):
            _, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)

    def test_invalid_cursors_raise(self):
        source, adapter, _ = self.adapter(backfill=True)
        for cursor in ("2026-13-01", "20260710", "2026-08-11", 5, True):
            with self.subTest(cursor=cursor), self.assertRaises(ValueError):
                adapter.fetch(source, cursor)

    def test_backfill_flag_must_be_bool(self):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        with self.assertRaises(ValueError):
            TxgQaAdapter(source, session=Mock(headers={}), backfill="yes")


class NationalSyncTxgQaBackfillTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"txg_qa": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS", {"N-COUNCIL-TXG-QA": "txg_qa"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-TXG-QA", "status": "OK",
                    "exit_code": 0, "warnings": []}), \
                patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": "github-actions"}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor

    def test_backfill_flag_reaches_adapter(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TXG-QA", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(constructor.call_args.kwargs["backfill"], True)

    def test_daily_run_passes_backfill_false(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TXG-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(constructor.call_args.kwargs["backfill"], False)


if __name__ == "__main__":
    unittest.main()
