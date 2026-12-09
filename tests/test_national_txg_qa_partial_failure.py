"""Tests for partial failures in daily Taichung QA transcript syncs."""
import copy
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

import requests

from intel_v2 import http_fetch
from national.adapters.txg_qa import TxgQaAdapter
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

MEETING_A = "11111111-1111-1111-1111-111111111111"
MEETING_B = "22222222-2222-2222-2222-222222222222"
MEETING_OLD = "44444444-4444-4444-4444-444444444444"

MAIN_WINDOW_START = "2026-03-13"
BACKFILL_WINDOW_START = "2026-07-11"
ROTATION_WINDOW_START = "2024-12-18"


def list_payload(date_start):
    if date_start in (MAIN_WINDOW_START, BACKFILL_WINDOW_START):
        rows = [{"proceedingsId": MEETING_A, "date": "2026-08-06T00:00:00",
                 "meetingTypeName": "業務質詢"},
                {"proceedingsId": MEETING_B, "date": "2026-08-05T00:00:00",
                 "meetingTypeName": "業務質詢"}]
    elif date_start == ROTATION_WINDOW_START:
        rows = [{"proceedingsId": MEETING_OLD, "date": "2025-01-10T00:00:00",
                 "meetingTypeName": "業務質詢"}]
    else:
        rows = []
    return {"success": True, "data": {"pageNumber": 1, "pageSize": 1000,
                                      "totalCount": len(rows),
                                      "totalPages": 1,
                                      "data": rows}}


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


class TxgQaPartialFailureTests(unittest.TestCase):
    def adapter(self, backfill=False, list_failures=None, detail_failures=None,
                detail_payloads=None):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        adapter = TxgQaAdapter(source, session=Mock(headers={}),
                               today=date(2026, 8, 10), lookback_days=30,
                               backfill=backfill)
        urls = []
        list_failures = list_failures or {}
        detail_failures = detail_failures or {}
        detail_payloads = detail_payloads or {}

        def fake(url, max_bytes):
            urls.append(url)
            path = urlsplit(url).path
            query = parse_qs(urlsplit(url).query)
            if path.endswith("/FrontList"):
                date_start = query["dateStart"][0]
                if date_start in list_failures:
                    raise list_failures[date_start]
                return list_payload(date_start)
            if path.endswith("/FrontDetail"):
                pid = query["id"][0]
                if pid in detail_failures:
                    raise detail_failures[pid]
                if pid in detail_payloads:
                    return detail_payloads[pid]
                return detail(pid)
            raise AssertionError("unexpected URL " + url)

        patcher = patch.object(adapter, "request", side_effect=fake)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, urls

    @staticmethod
    def detail_ids(urls):
        return [parse_qs(urlsplit(url).query)["id"][0]
                for url in urls if urlsplit(url).path.endswith("/FrontDetail")]

    def test_one_detail_connection_error_keeps_other_meetings(self):
        source, adapter, _ = self.adapter(
            detail_failures={MEETING_B: requests.ConnectionError("boom")})
        records, _ = adapter.fetch(source, None)
        external_ids = {r["external_id"] for r in records}
        self.assertIn("txg-qa:" + MEETING_A + ":0", external_ids)
        self.assertIn("txg-qa:" + MEETING_OLD + ":0", external_ids)
        self.assertFalse(any(eid.startswith("txg-qa:" + MEETING_B + ":")
                             for eid in external_ids))
        self.assertEqual(
            adapter.warnings,
            ["TXG QA detail fetch failed: " + MEETING_B + " (ConnectionError)"])

    def test_invalid_detail_payload_is_skipped_with_warning(self):
        source, adapter, _ = self.adapter(
            detail_payloads={MEETING_B: {"success": False, "data": None}})
        records, _ = adapter.fetch(source, None)
        external_ids = {r["external_id"] for r in records}
        self.assertIn("txg-qa:" + MEETING_A + ":0", external_ids)
        self.assertNotIn("txg-qa:" + MEETING_B + ":0", external_ids)
        self.assertIn(
            "TXG QA detail fetch failed: " + MEETING_B + " (ValueError)",
            adapter.warnings)

    def test_rotation_list_failure_keeps_main_window_records(self):
        source, adapter, urls = self.adapter(
            list_failures={ROTATION_WINDOW_START: requests.Timeout("slow")})
        records, cursor = adapter.fetch(source, None)
        external_ids = {r["external_id"] for r in records}
        self.assertIn("txg-qa:" + MEETING_A + ":0", external_ids)
        self.assertIn("txg-qa:" + MEETING_B + ":0", external_ids)
        self.assertIsNone(cursor)
        self.assertNotIn(MEETING_OLD, self.detail_ids(urls))
        self.assertIn("TXG QA rotation list fetch failed (Timeout)",
                      adapter.warnings)

    def test_main_list_failure_still_raises(self):
        source, adapter, _ = self.adapter(
            list_failures={MAIN_WINDOW_START: requests.ConnectionError("boom")})
        with self.assertRaises(requests.ConnectionError):
            adapter.fetch(source, None)

    def test_robots_disallowed_detail_still_raises(self):
        source, adapter, _ = self.adapter(
            detail_failures={MEETING_B: http_fetch.RobotsDisallowed("x")})
        with self.assertRaises(http_fetch.RobotsDisallowed):
            adapter.fetch(source, None)

    def test_backfill_detail_failure_keeps_cursor(self):
        source, adapter, _ = self.adapter(
            backfill=True,
            detail_failures={MEETING_B: requests.ConnectionError("boom")})
        records, cursor = adapter.fetch(source, None)
        external_ids = {r["external_id"] for r in records}
        self.assertIn("txg-qa:" + MEETING_A + ":0", external_ids)
        self.assertIsInstance(cursor, str)
        self.assertTrue(cursor)


if __name__ == "__main__":
    unittest.main()
