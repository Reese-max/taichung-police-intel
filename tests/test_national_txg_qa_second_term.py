"""Tests for the second-term walk that reaches the 2nd council term (2014-12-25..2018-12-24)."""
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
from national.txg_qa import councilor_name, is_police

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

MAIN_MEETING = "11111111-1111-1111-1111-111111111111"
SECOND_TERM_MEETING = "22222222-2222-2222-2222-222222222222"

# 2026-12-29 - 150 days, and the first day the 48 x 30-day rotation misses.
LOOKBACK_DAYS = 150
MAIN_START = "2026-08-01"
OLDEST_DAY = date(2018, 12, 25)
FIRST_UNROTATED_DAY = date(2022, 8, 21)
SECOND_TERM_START = date(2014, 12, 25)
SECOND_TERM_END = date(2018, 12, 24)


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_txg_qa_second_term", ROOT / "scripts/national-sync.py")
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
        "sessionDisplay": "第2屆第1次定期會",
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


def second_term_rows(start, end):
    if start <= "2015-05-20" <= end:
        return [{"proceedingsId": SECOND_TERM_MEETING,
                 "date": "2015-05-20T00:00:00",
                 "meetingTypeName": "市政總質詢"}]
    return []


class TxgQaSecondTermTests(unittest.TestCase):
    def adapter(self, today, older_terms=True, second_term=True, backfill=False,
                rows_for_window=None, timeout_starts=()):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        kwargs = {"session": Mock(headers={}), "today": today,
                  "lookback_days": LOOKBACK_DAYS, "backfill": backfill}
        if older_terms is not None:
            kwargs["older_terms"] = older_terms
        if second_term is not None:
            kwargs["second_term"] = second_term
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

    def test_daily_run_fetches_three_second_term_windows(self):
        source, adapter, urls = self.adapter(
            date(2026, 12, 29), rows_for_window=main_window_rows)
        _, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        lists = self.list_urls(urls)
        self.assertEqual(len(lists), 8)
        older = [self.window_of(url) for url in lists[2:5]]
        self.assertEqual(len(older), 3)
        for start, end in older:
            self.assertGreaterEqual(start, "2018-12-25")
            self.assertLessEqual(end, "2022-08-21")
            self.assertLessEqual(start, end)
        second = [self.window_of(url) for url in lists[5:]]
        self.assertEqual(len(second), 3)
        for start, end in second:
            self.assertGreaterEqual(start, "2014-12-25")
            self.assertLessEqual(end, "2018-12-24")
            self.assertLessEqual(start, end)

    def test_seventeen_daily_runs_cover_every_day_of_the_second_term(self):
        covered = set()
        for offset in range(17):
            today = date(2026, 12, 29) + timedelta(days=offset)
            source, adapter, urls = self.adapter(today)
            adapter.fetch(source, None)
            for url in self.list_urls(urls):
                start, end = self.window_of(url)
                if start < "2018-12-25":
                    self.assertLessEqual(end, "2018-12-24")
                    day = date.fromisoformat(start)
                    last = date.fromisoformat(end)
                    while day <= last:
                        covered.add(day)
                        day += timedelta(days=1)
        day = SECOND_TERM_START
        while day <= SECOND_TERM_END:
            self.assertIn(day, covered)
            day += timedelta(days=1)

    def test_second_term_meeting_becomes_council_qa_record(self):
        found = None
        for offset in range(17):
            today = date(2026, 12, 29) + timedelta(days=offset)
            source, adapter, _ = self.adapter(today, rows_for_window=second_term_rows)
            records, _ = adapter.fetch(source, None)
            hits = [r for r in records if r["event_date"] == "2015-05-20"]
            if hits:
                found = hits[0]
                break
        self.assertIsNotNone(found)
        self.assertEqual(found["kind"], "council_qa")
        self.assertEqual(found["external_id"], "txg-qa:" + SECOND_TERM_MEETING + ":0")
        self.assertEqual(found["case_number"], "第2屆第1次定期會 市政總質詢")
        self.assertEqual(found["event_date"], "2015-05-20")
        self.assertTrue(found["official_url"].endswith(SECOND_TERM_MEETING))

    def test_second_term_walk_is_independent_of_older_terms(self):
        source, adapter, urls = self.adapter(
            date(2026, 12, 29), second_term=None, rows_for_window=main_window_rows)
        adapter.fetch(source, None)
        for url in self.list_urls(urls):
            start, _ = self.window_of(url)
            self.assertGreaterEqual(start, "2018-12-25")

        source, adapter, urls = self.adapter(
            date(2026, 12, 29), older_terms=False, rows_for_window=main_window_rows)
        adapter.fetch(source, None)
        lists = self.list_urls(urls)
        self.assertEqual(len(lists), 5)
        for url in lists[2:]:
            start, end = self.window_of(url)
            self.assertGreaterEqual(start, "2014-12-25")
            self.assertLessEqual(end, "2018-12-24")

    def test_second_term_windows_only_on_daily_runs(self):
        source, adapter, urls = self.adapter(
            date(2026, 12, 29), backfill=True, rows_for_window=main_window_rows)
        adapter.fetch(source, None)
        self.assertEqual(len(self.list_urls(urls)), 1)

        source, adapter, urls = self.adapter(
            date(2026, 12, 29), rows_for_window=main_window_rows)
        adapter.fetch(source, "2026-12-01")
        self.assertEqual(len(self.list_urls(urls)), 1)

    def test_second_term_list_failure_keeps_main_records_and_continues(self):
        _, probe, urls = self.adapter(
            date(2026, 12, 29), rows_for_window=main_window_rows)
        probe.fetch(SOURCES["N-COUNCIL-TXG"], None)
        second_starts = [self.window_of(url)[0] for url in self.list_urls(urls)[5:]]
        self.assertEqual(len(second_starts), 3)

        source, adapter, urls = self.adapter(
            date(2026, 12, 29), rows_for_window=main_window_rows,
            timeout_starts={second_starts[1]})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(self.list_urls(urls)), 8)
        self.assertTrue(any(r["external_id"].startswith("txg-qa:" + MAIN_MEETING)
                            for r in records))
        self.assertIn("TXG QA second-term list fetch failed (Timeout)",
                      adapter.warnings)

    def test_meeting_listed_by_two_windows_is_read_once(self):
        def rows(start, end):
            if start == MAIN_START:
                return main_window_rows(start, end)
            if start < "2018-12-25":
                return [{"proceedingsId": SECOND_TERM_MEETING,
                         "date": "2015-05-20T00:00:00",
                         "meetingTypeName": "市政總質詢"}]
            return []

        source, adapter, urls = self.adapter(
            date(2026, 12, 29), rows_for_window=rows)
        records, _ = adapter.fetch(source, None)
        second_lists = [url for url in self.list_urls(urls)
                        if self.window_of(url)[0] < "2018-12-25"]
        self.assertEqual(len(second_lists), 3)
        details = [url for url in self.detail_urls(urls)
                   if parse_qs(urlsplit(url).query)["id"][0] == SECOND_TERM_MEETING]
        self.assertEqual(len(details), 1)
        ids = [r["external_id"] for r in records
               if r["external_id"].startswith("txg-qa:" + SECOND_TERM_MEETING)]
        self.assertEqual(len(ids), len(set(ids)))

    def test_second_term_window_over_cap_warns_and_reads_twenty(self):
        many = [{"proceedingsId": f"22222222-2222-2222-2222-{i:012d}",
                 "date": "2015-05-20T00:00:00",
                 "meetingTypeName": "市政總質詢"} for i in range(25)]

        def rows(start, end):
            if start == MAIN_START:
                return main_window_rows(start, end)
            if start <= "2015-05-20" <= end:
                return many
            return []

        hit = None
        for offset in range(60):
            today = date(2026, 12, 29) + timedelta(days=offset)
            source, adapter, urls = self.adapter(today, rows_for_window=rows)
            adapter.fetch(source, None)
            warnings = [w for w in adapter.warnings
                        if w.startswith("TXG QA second-term meeting cap reached:")]
            if any("kept 20 of 25" in w for w in warnings):
                hit = (adapter, urls, warnings)
                break
        self.assertIsNotNone(hit)
        adapter, urls, warnings = hit
        self.assertEqual(len(warnings), 1)
        self.assertRegex(warnings[0], r"kept 20 of 25 \(sub-window 1 of 2\)$")
        self.assertEqual(len(self.detail_urls(urls)), 20)

    def test_second_term_speaker_labels_seen_on_the_site(self):
        # Labels seen on the official site 2026-12-31 (see
        # COUNCIL_PREP_SOURCES.md 臺中第2屆議事錄探測結果): the 2nd term carries
        # a corrupted glyph ? in place of a name character, e.g. 張議員?分.
        self.assertEqual(councilor_name("張議員?分"), "張?分")
        self.assertEqual(councilor_name("張議員？分"), "張？分")
        self.assertTrue(is_police("警察局蔡局長義猛"))
        # Forms accepted or rejected before keep their result.
        self.assertEqual(councilor_name("吳議員佩芸"), "吳佩芸")
        self.assertIsNone(councilor_name("主席(張議長清照)"))
        self.assertIsNone(councilor_name("警察局蔡局長義猛"))
        self.assertIsNone(councilor_name("議員"))

    def test_second_term_must_be_bool(self):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        for bad in ("yes", 1, None, 0):
            with self.assertRaises(ValueError):
                TxgQaAdapter(source, session=Mock(headers={}), second_term=bad)


class NationalSyncTxgQaSecondTermTests(unittest.TestCase):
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

    def test_daily_run_passes_second_term(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TXG-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(constructor.call_args.kwargs["second_term"], True)

    def test_backfill_omits_second_term(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TXG-QA", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertNotIn("second_term", constructor.call_args.kwargs)


if __name__ == "__main__":
    unittest.main()
