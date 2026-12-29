"""Tests for the older-terms walk that reaches the start of the 3rd council term."""
import contextlib
import copy
import importlib.util
import io
import json
import unittest
from datetime import date, timedelta
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

import requests

from national.adapters.txg_qa import TxgQaAdapter
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

EMPTY_LIST = {"success": True, "data": {"pageNumber": 1, "pageSize": 1000,
                                        "totalCount": 0, "totalPages": 0, "data": []}}

MAIN_MEETING = "11111111-1111-1111-1111-111111111111"
THIRD_TERM_MEETING = "66666666-6666-6666-6666-666666666666"

# 2026-12-29 - 150 days, and the first day the 48 x 30-day rotation misses.
LOOKBACK_DAYS = 150
MAIN_START = "2026-08-01"
OLDEST_DAY = date(2018, 12, 25)
FIRST_UNROTATED_DAY = date(2022, 8, 21)


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_txg_qa_older_terms", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def list_payload(rows):
    return {"success": True, "data": {"pageNumber": 1, "pageSize": 1000,
                                      "totalCount": len(rows),
                                      "totalPages": 1 if rows else 0,
                                      "data": rows}}


def detail(pid):
    return {"success": True, "data": {
        "proceedingsId": pid,
        "meetingTypeName": "市政總質詢",
        "sessionDisplay": "第3屆第3次定期會",
        "proceedingContents": [
            {"speaker": {"name": "陳議員淑華"},
             "content": "請問警察局，詐騙案件今年增加多少？", "isDeleted": False},
            {"speaker": {"name": "警察局局長"},
             "content": "報告議員，本局會後提供完整統計資料供參。", "isDeleted": False},
        ],
    }}


def main_window_rows(start, end):
    if start == MAIN_START:
        return [{"proceedingsId": MAIN_MEETING, "date": "2026-08-06T00:00:00",
                 "meetingTypeName": "業務質詢"}]
    return []


def third_term_rows(start, end):
    if start <= "2020-05-20" <= end:
        return [{"proceedingsId": THIRD_TERM_MEETING,
                 "date": "2020-05-20T00:00:00",
                 "meetingTypeName": "市政總質詢"}]
    return []


class TxgQaOlderTermsTests(unittest.TestCase):
    def adapter(self, today, older_terms=True, backfill=False,
                rows_for_window=None, timeout_starts=()):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        kwargs = {"session": Mock(headers={}), "today": today,
                  "lookback_days": LOOKBACK_DAYS, "backfill": backfill}
        if older_terms is not None:
            kwargs["older_terms"] = older_terms
        adapter = TxgQaAdapter(source, **kwargs)
        urls = []

        def fake(url, max_bytes):
            urls.append(url)
            path = urlsplit(url).path
            query = parse_qs(urlsplit(url).query)
            if path.endswith("/FrontList"):
                if query["dateStart"][0] in timeout_starts:
                    raise requests.Timeout("simulated")
                rows = rows_for_window(query["dateStart"][0], query["dateEnd"][0]) \
                    if rows_for_window else []
                return list_payload(rows)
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

    def test_daily_run_fetches_three_older_windows(self):
        source, adapter, urls = self.adapter(
            date(2026, 12, 29), rows_for_window=main_window_rows)
        _, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        lists = self.list_urls(urls)
        self.assertEqual(len(lists), 5)
        older = [self.window_of(url) for url in lists[2:]]
        self.assertEqual(len(older), 3)
        for start, end in older:
            self.assertGreaterEqual(start, "2018-12-25")
            self.assertLessEqual(end, "2022-08-21")
            self.assertLessEqual(start, end)

    def test_fifteen_daily_runs_cover_every_day_of_the_older_range(self):
        covered = set()
        for offset in range(15):
            today = date(2026, 12, 29) + timedelta(days=offset)
            source, adapter, urls = self.adapter(today)
            adapter.fetch(source, None)
            for url in self.list_urls(urls)[-3:]:
                start, end = self.window_of(url)
                day = date.fromisoformat(start)
                last = date.fromisoformat(end)
                while day <= last:
                    covered.add(day)
                    day += timedelta(days=1)
        day = OLDEST_DAY
        while day <= FIRST_UNROTATED_DAY:
            self.assertIn(day, covered)
            day += timedelta(days=1)

    def test_third_term_meeting_becomes_council_qa_record(self):
        found = None
        for offset in range(15):
            today = date(2026, 12, 29) + timedelta(days=offset)
            source, adapter, _ = self.adapter(today, rows_for_window=third_term_rows)
            records, _ = adapter.fetch(source, None)
            hits = [r for r in records if r["event_date"] == "2020-05-20"]
            if hits:
                found = hits[0]
                break
        self.assertIsNotNone(found)
        self.assertEqual(found["kind"], "council_qa")
        self.assertEqual(found["external_id"], "txg-qa:" + THIRD_TERM_MEETING + ":0")
        self.assertEqual(found["case_number"], "第3屆第3次定期會 市政總質詢")
        self.assertEqual(found["event_date"], "2020-05-20")
        self.assertTrue(found["official_url"].endswith(THIRD_TERM_MEETING))

    def test_older_windows_only_on_daily_runs(self):
        source, adapter, urls = self.adapter(
            date(2026, 12, 29), older_terms=None, rows_for_window=main_window_rows)
        adapter.fetch(source, None)
        self.assertEqual(len(self.list_urls(urls)), 2)

        source, adapter, urls = self.adapter(
            date(2026, 12, 29), backfill=True, rows_for_window=main_window_rows)
        adapter.fetch(source, None)
        self.assertEqual(len(self.list_urls(urls)), 1)

        source, adapter, urls = self.adapter(
            date(2026, 12, 29), rows_for_window=main_window_rows)
        adapter.fetch(source, "2026-12-01")
        self.assertEqual(len(self.list_urls(urls)), 1)

    def test_older_list_failure_keeps_main_records_and_continues(self):
        _, probe, urls = self.adapter(
            date(2026, 12, 29), rows_for_window=main_window_rows)
        probe.fetch(SOURCES["N-COUNCIL-TXG"], None)
        older_starts = [self.window_of(url)[0] for url in self.list_urls(urls)[2:]]
        self.assertEqual(len(older_starts), 3)

        source, adapter, urls = self.adapter(
            date(2026, 12, 29), rows_for_window=main_window_rows,
            timeout_starts={older_starts[1]})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(self.list_urls(urls)), 5)
        self.assertTrue(any(r["external_id"].startswith("txg-qa:" + MAIN_MEETING)
                            for r in records))
        self.assertIn("TXG QA older-term list fetch failed (Timeout)",
                      adapter.warnings)

    def test_empty_daily_windows_still_warn_and_reread(self):
        source, adapter, _ = self.adapter(date(2026, 12, 29))
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertTrue(any(
            w.startswith("TXG QA daily windows yielded nothing: re-read the newest")
            for w in adapter.warnings))

        found = False
        for offset in range(15):
            today = date(2026, 12, 29) + timedelta(days=offset)
            source, adapter, _ = self.adapter(today, rows_for_window=third_term_rows)
            records, _ = adapter.fetch(source, None)
            if any(r["event_date"] == "2020-05-20" for r in records):
                found = True
                break
        self.assertTrue(found)
        self.assertTrue(any(
            w.startswith("TXG QA daily windows yielded nothing: re-read the newest")
            for w in adapter.warnings))

    def test_older_terms_must_be_bool(self):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        with self.assertRaises(ValueError):
            TxgQaAdapter(source, session=Mock(headers={}), older_terms="yes")


class NationalSyncTxgQaOlderTermsTests(unittest.TestCase):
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

    def test_daily_run_passes_older_terms(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TXG-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(constructor.call_args.kwargs["older_terms"], True)

    def test_backfill_omits_older_terms(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TXG-QA", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertNotIn("older_terms", constructor.call_args.kwargs)


if __name__ == "__main__":
    unittest.main()
