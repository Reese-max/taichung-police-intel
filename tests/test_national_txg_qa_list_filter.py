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
MEETING_B = "22222222-2222-2222-2222-222222222222"
MEETING_C = "33333333-3333-3333-3333-333333333333"

CONTENTS = [
    {"speaker": {"name": "陳議員淑華"},
     "content": "請問警察局，詐騙案件今年增加多少？", "isDeleted": False},
    {"speaker": {"name": "警察局局長"},
     "content": "報告議員，本局會後提供完整統計資料供參。", "isDeleted": False},
]


def list_payload():
    return {"success": True, "data": {
        "pageNumber": 1, "pageSize": 1000, "totalCount": 3, "totalPages": 1,
        "data": [
            {"proceedingsId": MEETING_A, "date": "2026-08-06T00:00:00",
             "meetingTypeName": "市政總質詢"},
            {"proceedingsId": MEETING_B, "date": "2026-08-07T00:00:00",
             "meetingTypeName": "大會"},
            {"proceedingsId": MEETING_C, "date": "2026-08-05T00:00:00"},
        ],
    }}


def detail(pid):
    if pid == MEETING_A:
        return {"success": True, "data": {
            "proceedingsId": MEETING_A,
            "meetingTypeName": "市政總質詢",
            "sessionDisplay": "第4屆第8次定期會",
            "proceedingContents": copy.deepcopy(CONTENTS),
        }}
    if pid == MEETING_C:
        return {"success": True, "data": {
            "proceedingsId": MEETING_C,
            "meetingTypeName": "業務質詢",
            "sessionDisplay": "第4屆第8次定期會",
            "proceedingContents": copy.deepcopy(CONTENTS),
        }}
    raise AssertionError("unexpected FrontDetail id " + pid)


class TxgQaListFilterTests(unittest.TestCase):
    def adapter(self):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        adapter = TxgQaAdapter(source, session=Mock(headers={}),
                               today=date(2026, 8, 10), lookback_days=30)
        urls = []

        def fake(url, max_bytes):
            urls.append(url)
            path = urlsplit(url).path
            if path.endswith("/FrontList"):
                return list_payload()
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

    def test_list_query_filters_by_police_keyword(self):
        source, adapter, urls = self.adapter()
        adapter.fetch(source, None)
        query = parse_qs(urlsplit(urls[0]).query)
        self.assertEqual(query["keywordList"], ["警察局"])
        self.assertEqual(query["dateStart"], ["2026-03-13"])
        self.assertEqual(query["dateEnd"], ["2026-08-10"])

    def test_non_interpellation_list_rows_are_not_fetched(self):
        source, adapter, urls = self.adapter()
        records, _ = adapter.fetch(source, None)
        self.assertEqual(set(self.detail_ids(urls)), {MEETING_A, MEETING_C})
        self.assertEqual(len(self.detail_ids(urls)), 2)
        self.assertEqual(len(records), 2)
        self.assertTrue(all(r["kind"] == "council_qa" for r in records))
        self.assertEqual({r["external_id"] for r in records},
                         {"txg-qa:" + MEETING_A + ":0", "txg-qa:" + MEETING_C + ":0"})

    def test_cap_applies_after_type_filter(self):
        source, adapter, urls = self.adapter()
        with patch.object(TxgQaAdapter, "MAX_MEETINGS", 2):
            adapter.fetch(source, None)
        self.assertEqual(adapter.warnings, [])
        self.assertEqual(set(self.detail_ids(urls)), {MEETING_A, MEETING_C})

        urls.clear()
        with patch.object(TxgQaAdapter, "MAX_MEETINGS", 1):
            adapter.fetch(source, None)
        self.assertEqual(self.detail_ids(urls), [MEETING_A])
        self.assertEqual(len(adapter.warnings), 1)
        self.assertTrue(adapter.warnings[0].startswith(
            "TXG QA meeting cap reached: kept 1 of 2"))


if __name__ == "__main__":
    unittest.main()
