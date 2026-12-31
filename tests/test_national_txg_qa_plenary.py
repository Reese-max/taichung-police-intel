"""Tests for the plenary (大會) walks that pick up sittings dropped by MEETING_TYPES."""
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
PLENARY_MEETING = "44444444-4444-4444-4444-444444444444"
FIRE_MEETING = "55555555-5555-5555-5555-555555555555"
GENERAL_MEETING = "66666666-6666-6666-6666-666666666666"
BLANK_MEETING = "77777777-7777-7777-7777-777777777777"

# 2026-12-29 - 150 days.
LOOKBACK_DAYS = 150
MAIN_START = "2026-08-01"
CURRENT_TERM_START = date(2022, 12, 25)
CURRENT_TERM_EVE = date(2022, 12, 24)
FIRST_TERM_START = date(2011, 12, 30)
OLDER_WINDOW_DAYS = 30


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_txg_qa_plenary", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def list_payload(rows):
    return {"success": True, "data": {"pageNumber": 1, "pageSize": 1000,
                                      "totalCount": len(rows),
                                      "totalPages": 1 if rows else 0,
                                      "data": rows}}


def detail(pid, meeting_type="市政總質詢", session="第3屆第5次定期會"):
    return {"success": True, "data": {
        "proceedingsId": pid,
        "meetingTypeName": meeting_type,
        "sessionDisplay": session,
        "proceedingContents": [
            {"speaker": {"name": "曾議員朝榮"},
             "content": "請問警察局，詐騙案件今年增加多少？", "isDeleted": False},
            {"speaker": {"name": "警察局刁局長建生"},
             "content": "報告議員，本局會後提供完整統計資料供參。", "isDeleted": False},
        ],
    }}


def fire_detail(pid):
    return {"success": True, "data": {
        "proceedingsId": pid,
        "meetingTypeName": "大會",
        "sessionDisplay": "第3屆第4次定期會",
        "proceedingContents": [
            {"speaker": {"name": "曾議員朝榮"},
             "content": "請問消防局局長，住宅用火災警報器裝設率多少？", "isDeleted": False},
            {"speaker": {"name": "消防局局長孫福佑"},
             "content": "報告議員，裝設率約九成五，持續推廣中。", "isDeleted": False},
        ],
    }}


def main_window_rows(start, end):
    if start == MAIN_START:
        return [{"proceedingsId": MAIN_MEETING, "date": "2026-08-06T00:00:00",
                 "meetingTypeName": "業務質詢"}]
    return []


class TxgQaPlenaryTests(unittest.TestCase):
    def adapter(self, today, plenary=True, backfill=False, rows_for_window=None,
                timeout_starts=(), details=None):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        kwargs = {"session": Mock(headers={}), "today": today,
                  "lookback_days": LOOKBACK_DAYS, "backfill": backfill}
        if plenary is not None:
            kwargs["plenary"] = plenary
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
                pid = query["id"][0]
                if details and pid in details:
                    return details[pid]
                return detail(pid)
            raise AssertionError("unexpected URL " + url)

        patcher = patch.object(adapter, "request", side_effect=fake)
        patcher.start()
        self.addCleanup(patcher.stop)

        meeting_calls = []
        original = adapter._meetings

        def spy(since, until, types=None):
            meeting_calls.append((since, until, types))
            return original(since, until, types=types)

        adapter._meetings = spy
        return source, adapter, urls, meeting_calls

    @staticmethod
    def list_urls(urls):
        return [url for url in urls if urlsplit(url).path.endswith("/FrontList")]

    @staticmethod
    def detail_urls(urls):
        return [url for url in urls if urlsplit(url).path.endswith("/FrontDetail")]

    @staticmethod
    def detail_ids(urls):
        return [parse_qs(urlsplit(url).query)["id"][0]
                for url in urls if urlsplit(url).path.endswith("/FrontDetail")]

    @staticmethod
    def window_of(url):
        query = parse_qs(urlsplit(url).query)
        return query["dateStart"][0], query["dateEnd"][0]

    def plenary_rows(self, day, pid=PLENARY_MEETING):
        def rows(start, end):
            if start <= day <= end:
                return [{"proceedingsId": pid,
                         "date": day + "T00:00:00",
                         "meetingTypeName": "大會"}]
            return []
        return rows

    def test_older_term_plenary_row_becomes_council_qa_record(self):
        found = []
        for offset in range(34):
            today = date(2027, 1, 3) + timedelta(days=offset)
            source, adapter, _, _ = self.adapter(
                today,
                rows_for_window=self.plenary_rows("2021-05-20"),
                details={PLENARY_MEETING: detail(PLENARY_MEETING, "大會")})
            records, _ = adapter.fetch(source, None)
            found = [r for r in records if r["event_date"] == "2021-05-20"]
            if found:
                break
        self.assertEqual(len(found), 1)
        record = found[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["external_id"],
                         "txg-qa:" + PLENARY_MEETING + ":0")
        self.assertEqual(record["case_number"], "第3屆第5次定期會 大會")
        self.assertTrue(record["case_number"].endswith(" 大會"))
        self.assertEqual(record["event_date"], "2021-05-20")
        self.assertTrue(record["official_url"].endswith(PLENARY_MEETING))

    def test_current_term_plenary_row_becomes_record(self):
        found = []
        for offset in range(17):
            today = date(2027, 1, 3) + timedelta(days=offset)
            source, adapter, _, _ = self.adapter(
                today,
                rows_for_window=self.plenary_rows("2026-07-31"),
                details={PLENARY_MEETING: detail(PLENARY_MEETING, "大會",
                                                 "第4屆第8次定期會")})
            records, _ = adapter.fetch(source, None)
            found = [r for r in records if r["event_date"] == "2026-07-31"]
            if found:
                break
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0]["external_id"],
                         "txg-qa:" + PLENARY_MEETING + ":0")
        self.assertTrue(found[0]["case_number"].endswith(" 大會"))
        self.assertTrue(found[0]["official_url"].endswith(PLENARY_MEETING))

    def test_plenary_windows_cover_current_and_older_terms(self):
        covered = set()
        covered17 = set()
        for offset in range(34):
            today = date(2027, 1, 3) + timedelta(days=offset)
            source, adapter, _, calls = self.adapter(today)
            adapter.fetch(source, None)
            for since, until, types in calls:
                if types is None:
                    continue
                day = date.fromisoformat(since)
                last = date.fromisoformat(until)
                while day <= last:
                    covered.add(day)
                    day += timedelta(days=1)
            if offset == 16:
                covered17 = set(covered)
        day = CURRENT_TERM_START
        while day <= date(2026, 12, 31):
            self.assertIn(day, covered17)
            day += timedelta(days=1)
        day = FIRST_TERM_START
        while day <= CURRENT_TERM_EVE:
            self.assertIn(day, covered)
            day += timedelta(days=1)

    def test_plenary_detail_with_only_fire_bureau_reply_gives_no_record(self):
        def rows(start, end):
            if end <= "2022-12-24":
                return [{"proceedingsId": FIRE_MEETING,
                         "date": "2020-06-10T00:00:00",
                         "meetingTypeName": "大會"}]
            return []

        source, adapter, urls, _ = self.adapter(
            date(2027, 1, 3), rows_for_window=rows,
            details={FIRE_MEETING: fire_detail(FIRE_MEETING)})
        records, _ = adapter.fetch(source, None)
        self.assertIn(FIRE_MEETING, self.detail_ids(urls))
        self.assertFalse(any(FIRE_MEETING in r["external_id"] for r in records))

    def test_plenary_walk_opens_only_plenary_types_and_dedupes(self):
        def rows(start, end):
            if end <= "2022-12-24":
                return [
                    {"proceedingsId": PLENARY_MEETING,
                     "date": "2020-06-10T00:00:00", "meetingTypeName": "大會"},
                    {"proceedingsId": GENERAL_MEETING,
                     "date": "2020-06-10T00:00:00", "meetingTypeName": "市政總質詢"},
                    {"proceedingsId": BLANK_MEETING,
                     "date": "2020-06-10T00:00:00", "meetingTypeName": ""},
                ]
            return []

        source, adapter, urls, _ = self.adapter(
            date(2027, 1, 3), rows_for_window=rows,
            details={PLENARY_MEETING: detail(PLENARY_MEETING, "大會")})
        records, _ = adapter.fetch(source, None)
        ids = self.detail_ids(urls)
        self.assertEqual(ids.count(PLENARY_MEETING), 1)
        self.assertNotIn(GENERAL_MEETING, ids)
        self.assertNotIn(BLANK_MEETING, ids)
        self.assertEqual(len(ids), len(set(ids)))
        self.assertTrue(any(r["external_id"].startswith("txg-qa:" + PLENARY_MEETING)
                            for r in records))

    def test_daily_cap_untouched_by_plenary_rows(self):
        sixty = [{"proceedingsId": "00000000-0000-0000-0000-%012d" % i,
                  "date": "2026-08-10T00:00:00", "meetingTypeName": "業務質詢"}
                 for i in range(60)]
        five = [{"proceedingsId": "99999999-0000-0000-0000-%012d" % i,
                 "date": "2026-08-11T00:00:00", "meetingTypeName": "大會"}
                for i in range(5)]

        def rows(start, end):
            if start == MAIN_START:
                return sixty + five
            return []

        source, adapter, urls, _ = self.adapter(
            date(2026, 12, 29), rows_for_window=rows)
        adapter.fetch(source, None)
        ids = set(self.detail_ids(urls))
        for row in sixty:
            self.assertIn(row["proceedingsId"], ids)

    def test_without_plenary_no_plenary_meeting_opened(self):
        def rows(start, end):
            if start == MAIN_START:
                return main_window_rows(start, end)
            if end <= "2022-12-24":
                return [{"proceedingsId": PLENARY_MEETING,
                         "date": "2020-06-10T00:00:00",
                         "meetingTypeName": "大會"}]
            return []

        source, adapter, urls, calls = self.adapter(
            date(2026, 12, 29), plenary=None, rows_for_window=rows)
        adapter.fetch(source, None)
        self.assertNotIn(PLENARY_MEETING, self.detail_ids(urls))
        self.assertFalse(any(types is not None for _, _, types in calls))
        self.assertFalse(any("plenary sittings" in warning
                             for warning in adapter.warnings))

    def test_no_plenary_walk_on_backfill_or_cursor(self):
        source, adapter, _, calls = self.adapter(
            date(2026, 12, 29), backfill=True,
            rows_for_window=main_window_rows)
        adapter.fetch(source, None)
        self.assertFalse(any(types is not None for _, _, types in calls))
        self.assertFalse(any("plenary sittings" in warning
                             for warning in adapter.warnings))

        source, adapter, _, calls = self.adapter(
            date(2026, 12, 29), rows_for_window=main_window_rows)
        adapter.fetch(source, "2026-12-01")
        self.assertFalse(any(types is not None for _, _, types in calls))
        self.assertFalse(any("plenary sittings" in warning
                             for warning in adapter.warnings))

    def test_plenary_list_failure_keeps_other_records_and_warns(self):
        today = date(2027, 1, 3)
        windows = -(-((today - CURRENT_TERM_START).days + 1)
                    // OLDER_WINDOW_DAYS)
        starts = []
        for step in range(3):
            visit = today.toordinal() * 3 + step
            starts.append((CURRENT_TERM_START + timedelta(
                days=(visit % windows) * OLDER_WINDOW_DAYS)).isoformat())

        def rows(start, end):
            if end <= "2022-12-24":
                return [{"proceedingsId": PLENARY_MEETING,
                         "date": "2020-06-10T00:00:00",
                         "meetingTypeName": "大會"}]
            return []

        source, adapter, urls, _ = self.adapter(
            today, rows_for_window=rows, timeout_starts={starts[0]},
            details={PLENARY_MEETING: detail(PLENARY_MEETING, "大會")})
        records, _ = adapter.fetch(source, None)
        self.assertIn("TXG QA plenary list fetch failed (Timeout)",
                      adapter.warnings)
        self.assertTrue(any(r["external_id"].startswith("txg-qa:" + PLENARY_MEETING)
                            for r in records))
        self.assertTrue(any(warning.startswith("TXG QA plenary sittings:")
                            for warning in adapter.warnings))

    def test_plenary_must_be_bool(self):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        for bad in (1, "yes", None):
            with self.assertRaises(ValueError):
                TxgQaAdapter(source, session=Mock(headers={}), plenary=bad)


class NationalSyncTxgQaPlenaryTests(unittest.TestCase):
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

    def test_daily_run_passes_plenary(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TXG-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(constructor.call_args.kwargs["plenary"], True)

    def test_backfill_omits_plenary(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TXG-QA", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertNotIn("plenary", constructor.call_args.kwargs)


class TxgQaPlenaryDocTests(unittest.TestCase):
    def test_probe_section_is_in_the_document(self):
        text = (ROOT / "docs/govintel/COUNCIL_PREP_SOURCES.md").read_text(
            encoding="utf-8")
        self.assertIn("### 臺中大會場次警察答詢探測結果", text)


if __name__ == "__main__":
    unittest.main()
