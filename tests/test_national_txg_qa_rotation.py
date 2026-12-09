import copy
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

from national.adapters.txg_qa import TxgQaAdapter
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

MEETING_A = "11111111-1111-1111-1111-111111111111"
MEETING_OLD = "44444444-4444-4444-4444-444444444444"
MEETING_OLD2 = "55555555-5555-5555-5555-555555555555"

MAIN_WINDOW_START = "2026-03-13"
ROTATION_WINDOW_START = "2024-12-18"


def list_payload(date_start, with_old2=False):
    if date_start == MAIN_WINDOW_START:
        rows = [{"proceedingsId": MEETING_A, "date": "2026-08-06T00:00:00",
                 "meetingTypeName": "業務質詢"}]
    elif date_start == ROTATION_WINDOW_START:
        rows = [{"proceedingsId": MEETING_A, "date": "2026-08-06T00:00:00",
                 "meetingTypeName": "業務質詢"},
                {"proceedingsId": MEETING_OLD, "date": "2025-01-10T00:00:00",
                 "meetingTypeName": "業務質詢"}]
        if with_old2:
            rows.append({"proceedingsId": MEETING_OLD2, "date": "2025-01-12T00:00:00",
                         "meetingTypeName": "業務質詢"})
    else:
        rows = []
    return {"success": True, "data": {"pageNumber": 1, "pageSize": 1000,
                                      "totalCount": len(rows),
                                      "totalPages": 1 if rows else 0,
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


class TxgQaRotationTests(unittest.TestCase):
    def adapter(self, backfill=False, with_old2=False):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        adapter = TxgQaAdapter(source, session=Mock(headers={}),
                               today=date(2026, 8, 10), lookback_days=30,
                               backfill=backfill)
        urls = []

        def fake(url, max_bytes):
            urls.append(url)
            path = urlsplit(url).path
            if path.endswith("/FrontList"):
                date_start = parse_qs(urlsplit(url).query)["dateStart"][0]
                return list_payload(date_start, with_old2)
            if path.endswith("/FrontDetail"):
                return detail(parse_qs(urlsplit(url).query)["id"][0])
            raise AssertionError("unexpected URL " + url)

        patcher = patch.object(adapter, "request", side_effect=fake)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, urls

    @staticmethod
    def list_urls(urls):
        return [url for url in urls if urlsplit(url).path.endswith("/FrontList")]

    @staticmethod
    def detail_ids(urls):
        return [parse_qs(urlsplit(url).query)["id"][0]
                for url in urls if urlsplit(url).path.endswith("/FrontDetail")]

    def test_daily_run_fetches_one_rotating_older_window(self):
        source, adapter, urls = self.adapter()
        _, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        lists = self.list_urls(urls)
        self.assertEqual(len(lists), 2)
        query = parse_qs(urlsplit(lists[1]).query)
        self.assertEqual(query["dateStart"], ["2024-12-18"])
        self.assertEqual(query["dateEnd"], ["2025-01-16"])
        self.assertEqual(query["keywordList"], ["警察局"])

    def test_rotation_records_append_after_main_window_records(self):
        source, adapter, urls = self.adapter()
        records, _ = adapter.fetch(source, None)
        by_id = {r["external_id"]: r for r in records}
        self.assertIn("txg-qa:" + MEETING_A + ":0", by_id)
        self.assertIn("txg-qa:" + MEETING_OLD + ":0", by_id)
        self.assertEqual(by_id["txg-qa:" + MEETING_OLD + ":0"]["event_date"], "2025-01-10")
        self.assertEqual(self.detail_ids(urls).count(MEETING_A), 1)

    def test_backfill_run_makes_no_rotation_request(self):
        source, adapter, urls = self.adapter(backfill=True)
        adapter.fetch(source, None)
        self.assertEqual(len(self.list_urls(urls)), 1)

    def test_resumed_daily_run_makes_no_rotation_request(self):
        source, adapter, urls = self.adapter()
        adapter.fetch(source, "2026-07-10")
        self.assertEqual(len(self.list_urls(urls)), 1)

    def test_rotation_cap_picks_sub_window(self):
        source, adapter, urls = self.adapter(with_old2=True)
        with patch.object(TxgQaAdapter, "MAX_ROTATION_MEETINGS", 1):
            adapter.fetch(source, None)
        detail_ids = self.detail_ids(urls)
        self.assertIn(MEETING_OLD, detail_ids)
        self.assertNotIn(MEETING_OLD2, detail_ids)
        self.assertEqual(
            [w for w in adapter.warnings
             if w.startswith("TXG QA rotation meeting cap reached")],
            ["TXG QA rotation meeting cap reached: kept 1 of 2 (sub-window 2 of 2)"])


if __name__ == "__main__":
    unittest.main()
