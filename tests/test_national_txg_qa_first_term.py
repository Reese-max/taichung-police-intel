"""Tests for the first-term walk that reaches the 1st council term's transcripts (2011-12-30..2014-12-24)."""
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

MAIN_MEETING = "11111111-1111-1111-1111-111111111111"
FIRST_TERM_MEETING = "33333333-3333-3333-3333-333333333333"

# 2026-12-29 - 150 days.
LOOKBACK_DAYS = 150
MAIN_START = "2026-08-01"
FIRST_TERM_START = date(2011, 12, 30)
FIRST_TERM_END = date(2014, 12, 24)


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_txg_qa_first_term", ROOT / "scripts/national-sync.py")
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
        "sessionDisplay": "第1屆第5次定期會",
        "proceedingContents": [
            {"speaker": {"name": "曾議員朝榮"},
             "content": "請問警察局，詐騙案件今年增加多少？", "isDeleted": False},
            {"speaker": {"name": "警察局刁局長建生"},
             "content": "報告議員，本局會後提供完整統計資料供參。", "isDeleted": False},
        ],
    }}


def main_window_rows(start, end):
    if start == MAIN_START:
        return [{"proceedingsId": MAIN_MEETING, "date": "2026-08-06T00:00:00",
                 "meetingTypeName": "業務質詢"}]
    return []


def first_term_rows(start, end):
    if start <= "2013-05-20" <= end:
        return [{"proceedingsId": FIRST_TERM_MEETING,
                 "date": "2013-05-20T00:00:00",
                 "meetingTypeName": "市政總質詢"}]
    return []


class TxgQaFirstTermTests(unittest.TestCase):
    def adapter(self, today, older_terms=False, second_term=False, first_term=True,
                backfill=False, rows_for_window=None, timeout_starts=()):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        kwargs = {"session": Mock(headers={}), "today": today,
                  "lookback_days": LOOKBACK_DAYS, "backfill": backfill}
        if older_terms is not None:
            kwargs["older_terms"] = older_terms
        if second_term is not None:
            kwargs["second_term"] = second_term
        if first_term is not None:
            kwargs["first_term"] = first_term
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
    def detail_urls(urls):
        return [url for url in urls if urlsplit(url).path.endswith("/FrontDetail")]

    @staticmethod
    def window_of(url):
        query = parse_qs(urlsplit(url).query)
        return query["dateStart"][0], query["dateEnd"][0]

    def test_daily_run_fetches_three_first_term_windows(self):
        source, adapter, urls = self.adapter(
            date(2026, 12, 29), rows_for_window=main_window_rows)
        _, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        lists = self.list_urls(urls)
        self.assertEqual(len(lists), 5)
        first = [self.window_of(url) for url in lists[2:]]
        self.assertEqual(len(first), 3)
        for start, end in first:
            self.assertGreaterEqual(start, "2011-12-30")
            self.assertLessEqual(end, "2014-12-24")
            self.assertLessEqual(start, end)

    def test_thirteen_daily_runs_cover_every_day_of_the_first_term(self):
        covered = set()
        for offset in range(13):
            today = date(2026, 12, 29) + timedelta(days=offset)
            source, adapter, urls = self.adapter(today)
            adapter.fetch(source, None)
            for url in self.list_urls(urls):
                start, end = self.window_of(url)
                if start < "2014-12-25":
                    self.assertLessEqual(end, "2014-12-24")
                    day = date.fromisoformat(start)
                    last = date.fromisoformat(end)
                    while day <= last:
                        covered.add(day)
                        day += timedelta(days=1)
        day = FIRST_TERM_START
        while day <= FIRST_TERM_END:
            self.assertIn(day, covered)
            day += timedelta(days=1)

    def test_first_term_meeting_becomes_council_qa_record(self):
        found = None
        for offset in range(13):
            today = date(2026, 12, 29) + timedelta(days=offset)
            source, adapter, _ = self.adapter(today, rows_for_window=first_term_rows)
            records, _ = adapter.fetch(source, None)
            hits = [r for r in records if r["event_date"] == "2013-05-20"]
            if hits:
                found = hits[0]
                break
        self.assertIsNotNone(found)
        self.assertEqual(found["kind"], "council_qa")
        self.assertEqual(found["external_id"], "txg-qa:" + FIRST_TERM_MEETING + ":0")
        self.assertEqual(found["case_number"], "第1屆第5次定期會 市政總質詢")
        self.assertEqual(found["event_date"], "2013-05-20")
        self.assertTrue(found["official_url"].endswith(FIRST_TERM_MEETING))

    def test_first_term_walk_runs_after_second_term_and_dedupes(self):
        def rows(start, end):
            if start == MAIN_START:
                return main_window_rows(start, end)
            if start < "2014-12-25":
                return [{"proceedingsId": FIRST_TERM_MEETING,
                         "date": "2013-05-20T00:00:00",
                         "meetingTypeName": "市政總質詢"}]
            return []

        source, adapter, urls = self.adapter(
            date(2026, 12, 29), older_terms=True, second_term=True,
            rows_for_window=rows)
        adapter.fetch(source, None)
        lists = self.list_urls(urls)
        self.assertEqual(len(lists), 11)
        for url in lists[5:8]:
            start, end = self.window_of(url)
            self.assertGreaterEqual(start, "2014-12-25")
            self.assertLessEqual(end, "2018-12-24")
        for url in lists[8:]:
            start, end = self.window_of(url)
            self.assertGreaterEqual(start, "2011-12-30")
            self.assertLessEqual(end, "2014-12-24")
        details = [url for url in self.detail_urls(urls)
                   if parse_qs(urlsplit(url).query)["id"][0] == FIRST_TERM_MEETING]
        self.assertEqual(len(details), 1)

    def test_without_first_term_no_request_starts_before_second_term(self):
        source, adapter, urls = self.adapter(
            date(2026, 12, 29), older_terms=True, second_term=True,
            first_term=None, rows_for_window=main_window_rows)
        adapter.fetch(source, None)
        for url in self.list_urls(urls):
            start, _ = self.window_of(url)
            self.assertGreaterEqual(start, "2014-12-25")

    def test_first_term_windows_only_on_daily_runs(self):
        source, adapter, urls = self.adapter(
            date(2026, 12, 29), backfill=True, rows_for_window=main_window_rows)
        adapter.fetch(source, None)
        self.assertEqual(len(self.list_urls(urls)), 1)

        source, adapter, urls = self.adapter(
            date(2026, 12, 29), rows_for_window=main_window_rows)
        adapter.fetch(source, "2026-12-01")
        self.assertEqual(len(self.list_urls(urls)), 1)

    def test_first_term_list_failure_keeps_main_records_and_continues(self):
        def rows(start, end):
            if start == MAIN_START:
                return main_window_rows(start, end)
            if start < "2014-12-25":
                return [{"proceedingsId": FIRST_TERM_MEETING,
                         "date": "2013-05-20T00:00:00",
                         "meetingTypeName": "市政總質詢"}]
            return []

        _, probe, urls = self.adapter(
            date(2026, 12, 29), rows_for_window=main_window_rows)
        probe.fetch(SOURCES["N-COUNCIL-TXG"], None)
        first_starts = [self.window_of(url)[0] for url in self.list_urls(urls)[2:]]
        self.assertEqual(len(first_starts), 3)

        source, adapter, urls = self.adapter(
            date(2026, 12, 29), rows_for_window=rows,
            timeout_starts={first_starts[1]})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(self.list_urls(urls)), 5)
        self.assertTrue(any(r["external_id"].startswith("txg-qa:" + MAIN_MEETING)
                            for r in records))
        self.assertTrue(any(r["external_id"].startswith("txg-qa:" + FIRST_TERM_MEETING)
                            for r in records))
        self.assertIn("TXG QA first-term list fetch failed (Timeout)",
                      adapter.warnings)

    def test_first_term_must_be_bool(self):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        for bad in ("yes", 1, 0, None):
            with self.assertRaises(ValueError):
                TxgQaAdapter(source, session=Mock(headers={}), first_term=bad)


class NationalSyncTxgQaFirstTermTests(unittest.TestCase):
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

    def test_daily_run_passes_first_term(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TXG-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(constructor.call_args.kwargs["first_term"], True)

    def test_backfill_omits_first_term(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TXG-QA", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertNotIn("first_term", constructor.call_args.kwargs)


class TxgQaFirstTermDocTests(unittest.TestCase):
    def test_probe_section_is_in_the_document(self):
        text = (ROOT / "docs/govintel/COUNCIL_PREP_SOURCES.md").read_text(
            encoding="utf-8")
        self.assertIn("### 臺中第1屆議事錄探測結果", text)


if __name__ == "__main__":
    unittest.main()
