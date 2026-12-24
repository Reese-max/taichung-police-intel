import copy
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

from national.adapters.txg_qa import TxgQaAdapter
from national.loader import normalize
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

MEETING_A = "11111111-1111-1111-1111-111111111111"
MEETING_B = "22222222-2222-2222-2222-222222222222"


def list_rows():
    return [
        {"proceedingsId": MEETING_A, "date": "2026-08-06T00:00:00"},
        {"proceedingsId": MEETING_A, "date": "2026-08-06T00:00:00"},
        {"proceedingsId": MEETING_B, "date": "2026-08-07T00:00:00"},
    ]


def detail(pid):
    if pid == MEETING_A:
        return {"success": True, "data": {
            "proceedingsId": MEETING_A,
            "meetingTypeName": "市政總質詢",
            "sessionDisplay": "第4屆第8次定期會",
            "proceedingContents": [
                {"speaker": {"name": "陳議員淑華"},
                 "content": "請問警察局，詐騙案件今年增加多少？", "isDeleted": False},
                {"speaker": {"name": "警察局局長"},
                 "content": "報告議員，本局會後提供完整統計資料供參。", "isDeleted": False},
                {"speaker": {"name": "陳議員淑華"},
                 "content": "已刪除發言", "isDeleted": True},
            ],
        }}
    return {"success": True, "data": {
        "proceedingsId": MEETING_B,
        "meetingTypeName": "大會",
        "sessionDisplay": "第4屆第8次定期會",
        "proceedingContents": [
            {"speaker": {"name": "主席"}, "content": "開會", "isDeleted": False},
        ],
    }}


class TxgQaAdapterTests(unittest.TestCase):
    def adapter(self, list_payload=None):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        adapter = TxgQaAdapter(source, session=Mock(headers={}),
                               today=date(2026, 8, 10), lookback_days=30)
        urls = []

        def fake(url, max_bytes):
            urls.append(url)
            path = urlsplit(url).path
            if path.endswith("/FrontList"):
                if list_payload is not None:
                    return list_payload
                return {"success": True, "data": {"pageNumber": 1, "pageSize": 1000,
                                                  "totalCount": 3, "totalPages": 1,
                                                  "data": list_rows()}}
            if path.endswith("/FrontDetail"):
                return detail(parse_qs(urlsplit(url).query)["id"][0])
            raise AssertionError("unexpected URL " + url)

        patcher = patch.object(adapter, "request", side_effect=fake)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, urls

    def test_fetch_pairs_police_exchange_into_council_qa_record(self):
        source, adapter, _ = self.adapter()
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["external_id"], "txg-qa:" + MEETING_A + ":0")
        self.assertEqual(record["event_date"], "2026-08-06")
        self.assertEqual(record["proposer"], "陳淑華")
        self.assertEqual(record["case_number"], "第4屆第8次定期會 市政總質詢")
        self.assertEqual(record["official_url"],
                         "https://yishi.tccc.gov.tw/meeting-records/" + MEETING_A)
        normalize(source, record)

    def test_requests_stay_in_lookback_window_and_api_prefix(self):
        source, adapter, urls = self.adapter()
        adapter.fetch(source, None)
        query = parse_qs(urlsplit(urls[0]).query)
        self.assertEqual(query["dateStart"], ["2026-03-13"])
        self.assertEqual(query["dateEnd"], ["2026-08-10"])
        for url in urls:
            self.assertTrue(url.startswith("https://yishi.tccc.gov.tw/api/ProceedingsBackWeb/"), url)
        details = [url for url in urls if urlsplit(url).path.endswith("/FrontDetail")]
        self.assertEqual(len(details), 2)

    def test_daily_fetch_covers_transcript_publication_lag(self):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        adapter = TxgQaAdapter(source, session=Mock(headers={}),
                               today=date(2026, 12, 8))
        urls = []
        lag_meeting = "33333333-3333-3333-3333-333333333333"

        def fake(url, max_bytes):
            urls.append(url)
            path = urlsplit(url).path
            if path.endswith("/FrontList"):
                return {"success": True, "data": {"pageNumber": 1, "pageSize": 1000,
                                                  "totalCount": 1, "totalPages": 1,
                                                  "data": [{"proceedingsId": lag_meeting,
                                                            "date": "2026-09-03T00:00:00"}]}}
            if path.endswith("/FrontDetail"):
                self.assertEqual(parse_qs(urlsplit(url).query)["id"], [lag_meeting])
                return {"success": True, "data": {
                    "proceedingsId": lag_meeting,
                    "meetingTypeName": "業務質詢",
                    "sessionDisplay": "第4屆第9次定期會",
                    "proceedingContents": [
                        {"speaker": {"name": "陳議員淑華"},
                         "content": "請問警察局，詐騙案件今年增加多少？", "isDeleted": False},
                        {"speaker": {"name": "警察局局長"},
                         "content": "報告議員，本局會後提供完整統計資料供參。", "isDeleted": False},
                    ],
                }}
            raise AssertionError("unexpected URL " + url)

        with patch.object(adapter, "request", side_effect=fake):
            records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        query = parse_qs(urlsplit(urls[0]).query)
        self.assertEqual(query["dateStart"], ["2026-07-11"])
        self.assertEqual(query["dateEnd"], ["2026-12-08"])
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["external_id"], "txg-qa:" + lag_meeting + ":0")
        self.assertEqual(record["event_date"], "2026-09-03")
        self.assertEqual(record["proposer"], "陳淑華")
        self.assertEqual(record["case_number"], "第4屆第9次定期會 業務質詢")
        normalize(source, record)

    def test_resume_cursor_is_rejected(self):
        source, adapter, _ = self.adapter()
        with self.assertRaises(ValueError):
            adapter.fetch(source, 2)

    def test_failed_list_payload_raises(self):
        source, adapter, _ = self.adapter(list_payload={"success": False})
        with self.assertRaises(ValueError):
            adapter.fetch(source, None)

    def test_lookback_days_must_be_positive_int(self):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        with self.assertRaises(ValueError):
            TxgQaAdapter(source, session=Mock(headers={}), lookback_days=0)

    def test_meeting_cap_keeps_newest_meeting_and_warns(self):
        source, adapter, urls = self.adapter()
        with patch.object(TxgQaAdapter, "MAX_MEETINGS", 1):
            records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        details = [parse_qs(urlsplit(url).query)["id"][0] for url in urls
                   if urlsplit(url).path.endswith("/FrontDetail")]
        # The cap keeps only MEETING_B, which has no exchange, so the run then
        # re-reads the latest meetings, oldest first.
        self.assertEqual(details, [MEETING_B, MEETING_A, MEETING_B])
        self.assertEqual([record["event_date"] for record in records], ["2026-08-06"])
        self.assertEqual(len(adapter.warnings), 2)
        self.assertTrue(adapter.warnings[0].startswith("TXG QA meeting cap reached"))
        self.assertIn("re-read the newest 2 meetings", adapter.warnings[1])

    def test_empty_list_makes_no_detail_requests(self):
        source, adapter, urls = self.adapter(list_payload={
            "success": True, "data": {"pageNumber": 1, "pageSize": 1000,
                                      "totalCount": 0, "totalPages": 0, "data": []}})
        records, cursor = adapter.fetch(source, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertFalse(any(urlsplit(url).path.endswith("/FrontDetail") for url in urls))


if __name__ == "__main__":
    unittest.main()
