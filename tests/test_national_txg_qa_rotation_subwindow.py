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


def list_payload(rows):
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


class TxgQaRotationSubwindowTests(unittest.TestCase):
    def adapter(self, today):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        adapter = TxgQaAdapter(source, session=Mock(headers={}),
                               today=today, lookback_days=30)
        urls = []
        calls = {"front_list": 0}

        def fake(url, max_bytes):
            urls.append(url)
            path = urlsplit(url).path
            if path.endswith("/FrontList"):
                calls["front_list"] += 1
                if calls["front_list"] == 1:
                    rows = [{"proceedingsId": MEETING_A,
                             "date": "2026-08-06T00:00:00",
                             "meetingTypeName": "業務質詢"}]
                else:
                    rows = [{"proceedingsId": MEETING_OLD,
                             "date": "2025-01-10T00:00:00",
                             "meetingTypeName": "業務質詢"},
                            {"proceedingsId": MEETING_OLD2,
                             "date": "2025-01-12T00:00:00",
                             "meetingTypeName": "業務質詢"}]
                return list_payload(rows)
            if path.endswith("/FrontDetail"):
                return detail(parse_qs(urlsplit(url).query)["id"][0])
            raise AssertionError("unexpected URL " + url)

        patcher = patch.object(adapter, "request", side_effect=fake)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, urls

    @staticmethod
    def detail_ids(urls):
        return [parse_qs(urlsplit(url).query)["id"][0]
                for url in urls if urlsplit(url).path.endswith("/FrontDetail")]

    @staticmethod
    def record_ids(records):
        return {r["external_id"] for r in records}

    def test_rotation_cap_sub_window_2_of_2(self):
        source, adapter, urls = self.adapter(date(2026, 8, 10))
        with patch.object(TxgQaAdapter, "MAX_ROTATION_MEETINGS", 1):
            records, _ = adapter.fetch(source, None)
        detail_ids = self.detail_ids(urls)
        self.assertIn(MEETING_OLD, detail_ids)
        self.assertNotIn(MEETING_OLD2, detail_ids)
        self.assertIn(
            "TXG QA rotation meeting cap reached: kept 1 of 2 (sub-window 2 of 2)",
            adapter.warnings)
        self.assertIn("txg-qa:" + MEETING_A + ":0", self.record_ids(records))

    def test_rotation_cap_next_visit_picks_sub_window_1_of_2(self):
        source, adapter, urls = self.adapter(date(2026, 9, 27))
        with patch.object(TxgQaAdapter, "MAX_ROTATION_MEETINGS", 1):
            records, _ = adapter.fetch(source, None)
        detail_ids = self.detail_ids(urls)
        self.assertIn(MEETING_OLD2, detail_ids)
        self.assertNotIn(MEETING_OLD, detail_ids)
        self.assertIn(
            "TXG QA rotation meeting cap reached: kept 1 of 2 (sub-window 1 of 2)",
            adapter.warnings)
        self.assertIn("txg-qa:" + MEETING_A + ":0", self.record_ids(records))

    def test_rotation_under_cap_fetches_all_without_warning(self):
        source, adapter, urls = self.adapter(date(2026, 8, 10))
        records, _ = adapter.fetch(source, None)
        detail_ids = self.detail_ids(urls)
        self.assertIn(MEETING_OLD, detail_ids)
        self.assertIn(MEETING_OLD2, detail_ids)
        self.assertFalse(any(
            w.startswith("TXG QA rotation meeting cap reached")
            for w in adapter.warnings))
        self.assertIn("txg-qa:" + MEETING_A + ":0", self.record_ids(records))


if __name__ == "__main__":
    unittest.main()
