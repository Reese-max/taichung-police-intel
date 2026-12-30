"""Tests for reading several rotation windows per daily run."""
import contextlib
import copy
import importlib.util
import io
import json
import unittest
import uuid
from datetime import date, timedelta
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

import requests

from national.adapters.txg_qa import TxgQaAdapter
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

TODAY = date(2026, 8, 10)
MAIN_MEETING = "11111111-1111-1111-1111-111111111111"
SHARED_MEETING = "33333333-3333-3333-3333-333333333333"


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_txg_qa_rotation_speed", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def list_payload(rows):
    return {"success": True, "data": {"pageNumber": 1, "pageSize": 1000,
                                      "totalCount": len(rows),
                                      "totalPages": 1 if rows else 0,
                                      "data": rows}}


def meeting_row(pid, day="2025-01-10"):
    return {"proceedingsId": pid, "date": day + "T00:00:00",
            "meetingTypeName": "業務質詢"}


def window_meeting(start):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "txg-qa-window-" + start))


def detail(pid):
    return {"success": True, "data": {
        "proceedingsId": pid,
        "meetingTypeName": "業務質詢",
        "sessionDisplay": "第4屆第8次定期會",
        "proceedingContents": [
            {"speaker": {"name": "陳議員淑華"},
             "content": "請問警察局，詐騙案件今年增加多少？", "isDeleted": False},
            {"speaker": {"name": "警察局局長"},
             "content": "報告議員，本局會後提供完整統計資料供參。", "isDeleted": False},
        ],
    }}


def rotation_windows(today, per_run):
    """Expected rotation (dateStart, dateEnd) pairs in request order."""
    since = today - timedelta(days=TxgQaAdapter.DAILY_LOOKBACK_DAYS)
    expected = []
    for step in range(per_run):
        visit = today.toordinal() * per_run + step
        index = visit % TxgQaAdapter.ROTATION_WINDOWS
        rot_until = since - timedelta(
            days=1 + index * TxgQaAdapter.ROTATION_WINDOW_DAYS)
        rot_since = rot_until - timedelta(
            days=TxgQaAdapter.ROTATION_WINDOW_DAYS - 1)
        expected.append((rot_since.isoformat(), rot_until.isoformat()))
    return expected


class TxgQaRotationSpeedTests(unittest.TestCase):
    def adapter(self, today=TODAY, per_run=None, rows_for_window=None,
                timeout_starts=()):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        kwargs = {"session": Mock(headers={}), "today": today,
                  "lookback_days": 150}
        if per_run is not None:
            kwargs["rotation_windows_per_run"] = per_run
        adapter = TxgQaAdapter(source, **kwargs)
        if rows_for_window is None:
            main_start = (today - timedelta(
                days=TxgQaAdapter.DAILY_LOOKBACK_DAYS)).isoformat()

            def rows_for_window(start, end):
                if start == main_start:
                    return [meeting_row(MAIN_MEETING, "2026-08-06")]
                return []
        urls = []

        def fake(url, max_bytes):
            urls.append(url)
            path = urlsplit(url).path
            query = parse_qs(urlsplit(url).query)
            if path.endswith("/FrontList"):
                if query["dateStart"][0] in timeout_starts:
                    raise requests.Timeout("simulated")
                return list_payload(
                    rows_for_window(query["dateStart"][0], query["dateEnd"][0]))
            if path.endswith("/FrontDetail"):
                return detail(query["id"][0])
            raise AssertionError("unexpected URL " + url)

        patcher = patch.object(adapter, "request", side_effect=fake)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, urls

    @staticmethod
    def list_urls(urls):
        return [url for url in urls if urlsplit(url).path.endswith("/FrontList")]

    @staticmethod
    def window_of(url):
        query = parse_qs(urlsplit(url).query)
        return query["dateStart"][0], query["dateEnd"][0]

    @staticmethod
    def detail_ids(urls):
        return [parse_qs(urlsplit(url).query)["id"][0]
                for url in urls if urlsplit(url).path.endswith("/FrontDetail")]

    def test_daily_run_fetches_eight_rotation_windows(self):
        source, adapter, urls = self.adapter(per_run=8)
        _, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        lists = self.list_urls(urls)
        self.assertEqual(len(lists), 9)
        self.assertEqual(
            self.window_of(lists[0]),
            ((TODAY - timedelta(days=TxgQaAdapter.DAILY_LOOKBACK_DAYS)).isoformat(),
             TODAY.isoformat()))
        expected = rotation_windows(TODAY, 8)
        self.assertEqual(len(set(expected)), 8)
        self.assertEqual([self.window_of(url) for url in lists[1:]], expected)

    def test_six_days_visit_all_48_window_indexes(self):
        seen = set()
        for offset in range(6):
            today = TODAY + timedelta(days=offset)
            source, adapter, urls = self.adapter(today=today, per_run=8)
            adapter.fetch(source, None)
            since = today - timedelta(days=TxgQaAdapter.DAILY_LOOKBACK_DAYS)
            for url in self.list_urls(urls)[1:]:
                _, end = self.window_of(url)
                index = ((since - date.fromisoformat(end)).days - 1) \
                    // TxgQaAdapter.ROTATION_WINDOW_DAYS
                seen.add(index)
        self.assertEqual(seen, set(range(TxgQaAdapter.ROTATION_WINDOWS)))

    def test_default_fetches_one_rotation_window(self):
        source, adapter, urls = self.adapter()
        adapter.fetch(source, None)
        lists = self.list_urls(urls)
        self.assertEqual(len(lists), 2)
        self.assertEqual(self.window_of(lists[1]),
                         rotation_windows(TODAY, 1)[0])
        # Same dates the pre-change rotation test asserts for TODAY:
        # index = TODAY.toordinal() % 48 = 14, counted back from the main
        # window start (TODAY - DAILY_LOOKBACK_DAYS = 2026-03-13).
        index = TODAY.toordinal() % TxgQaAdapter.ROTATION_WINDOWS
        self.assertEqual(index, 14)
        since = TODAY - timedelta(days=TxgQaAdapter.DAILY_LOOKBACK_DAYS)
        rot_until = since - timedelta(
            days=1 + index * TxgQaAdapter.ROTATION_WINDOW_DAYS)
        rot_since = rot_until - timedelta(
            days=TxgQaAdapter.ROTATION_WINDOW_DAYS - 1)
        self.assertEqual((rot_since.isoformat(), rot_until.isoformat()),
                         ("2024-12-18", "2025-01-16"))
        self.assertEqual(self.window_of(lists[1]),
                         (rot_since.isoformat(), rot_until.isoformat()))

    def test_failed_rotation_window_does_not_stop_the_others(self):
        starts = [start for start, _ in rotation_windows(TODAY, 8)]

        def rows(start, end):
            if start == (TODAY - timedelta(
                    days=TxgQaAdapter.DAILY_LOOKBACK_DAYS)).isoformat():
                return [meeting_row(MAIN_MEETING, "2026-08-06")]
            return [meeting_row(window_meeting(start))]

        source, adapter, urls = self.adapter(
            per_run=8, rows_for_window=rows, timeout_starts={starts[2]})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(self.list_urls(urls)), 9)
        found = {record["external_id"] for record in records}
        for step, start in enumerate(starts):
            external_id = "txg-qa:" + window_meeting(start) + ":0"
            if step == 2:
                self.assertNotIn(external_id, found)
            else:
                self.assertIn(external_id, found)
        self.assertEqual(
            [w for w in adapter.warnings
             if w.startswith("TXG QA rotation list fetch failed")],
            ["TXG QA rotation list fetch failed (Timeout)"])

    def test_meeting_listed_in_two_windows_is_read_once(self):
        starts = [start for start, _ in rotation_windows(TODAY, 8)]
        shared_starts = {starts[1], starts[4]}

        def rows(start, end):
            if start in shared_starts:
                return [meeting_row(SHARED_MEETING)]
            if start == (TODAY - timedelta(
                    days=TxgQaAdapter.DAILY_LOOKBACK_DAYS)).isoformat():
                return [meeting_row(MAIN_MEETING, "2026-08-06")]
            return []

        source, adapter, urls = self.adapter(per_run=8, rows_for_window=rows)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(self.detail_ids(urls).count(SHARED_MEETING), 1)
        self.assertTrue(any(
            record["external_id"].startswith("txg-qa:" + SHARED_MEETING)
            for record in records))

    def test_rotation_windows_per_run_must_be_valid(self):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        for bad in (0, 49, True, "8"):
            with self.assertRaises(ValueError, msg=repr(bad)):
                TxgQaAdapter(source, session=Mock(headers={}),
                             rotation_windows_per_run=bad)


class NationalSyncTxgQaRotationSpeedTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"txg_qa": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-COUNCIL-TXG-QA": "txg_qa"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-TXG-QA", "status": "OK",
                    "exit_code": 0, "warnings": []}), \
                patch.dict(self.cli.os.environ,
                           {"NATIONAL_RUNNER": "github-actions"}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor

    def test_daily_run_passes_eight_windows_per_run(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TXG-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertEqual(
            constructor.call_args.kwargs["rotation_windows_per_run"], 8)

    def test_backfill_omits_windows_per_run(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TXG-QA", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertNotIn("rotation_windows_per_run",
                         constructor.call_args.kwargs)


if __name__ == "__main__":
    unittest.main()
