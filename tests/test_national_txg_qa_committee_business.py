"""Tests for the committee-prefixed business-QA types (X業務質詢) of the older terms."""
import copy
import json
import unittest
from datetime import date, timedelta
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

from national.adapters.txg_qa import TxgQaAdapter
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

POLICE_COMMITTEE_MEETING = "22222222-2222-2222-2222-222222222222"
BLANK_MEETING = "77777777-7777-7777-7777-777777777777"
FIRE_COMMITTEE_MEETING = "88888888-8888-8888-8888-888888888888"
PLENARY_DETAIL_MEETING = "99999999-9999-9999-9999-999999999999"

EXCLUDED_TYPES = {
    "民政業務質詢": "aaaaaaa1-0000-0000-0000-000000000000",
    "財政經濟業務質詢": "aaaaaaa2-0000-0000-0000-000000000000",
    "教育文化業務質詢": "aaaaaaa3-0000-0000-0000-000000000000",
    "交通地政業務質詢": "aaaaaaa4-0000-0000-0000-000000000000",
    "都發建設水利業務質詢": "aaaaaaa5-0000-0000-0000-000000000000",
}

LOOKBACK_DAYS = 150


def list_payload(rows):
    return {"success": True, "data": {"pageNumber": 1, "pageSize": 1000,
                                      "totalCount": len(rows),
                                      "totalPages": 1 if rows else 0,
                                      "data": rows}}


def detail(pid, meeting_type="警消環衛業務質詢", session="第3屆第6次定期會"):
    return {"success": True, "data": {
        "proceedingsId": pid,
        "meetingTypeName": meeting_type,
        "sessionDisplay": session,
        "proceedingContents": [
            {"speaker": {"name": "曾議員朝榮"},
             "content": "請問警察局，詐騙案件今年增加多少？", "isDeleted": False},
            {"speaker": {"name": "警察局蔡局長蒼柏"},
             "content": "報告議員，本局會後提供完整統計資料供參。", "isDeleted": False},
        ],
    }}


def fire_detail(pid):
    return {"success": True, "data": {
        "proceedingsId": pid,
        "meetingTypeName": "警消環衛業務質詢",
        "sessionDisplay": "第3屆第6次定期會",
        "proceedingContents": [
            {"speaker": {"name": "曾議員朝榮"},
             "content": "請問消防局局長，住宅用火災警報器裝設率多少？", "isDeleted": False},
            {"speaker": {"name": "消防局曾局長進財"},
             "content": "報告議員，裝設率約九成五，持續推廣中。", "isDeleted": False},
        ],
    }}


class TxgQaCommitteeBusinessTests(unittest.TestCase):
    def adapter(self, today, rows_for_window=None, details=None, **flags):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        adapter = TxgQaAdapter(source, session=Mock(headers={}), today=today,
                               lookback_days=LOOKBACK_DAYS, **flags)
        urls = []

        def fake(url, max_bytes):
            urls.append(url)
            path = urlsplit(url).path
            query = parse_qs(urlsplit(url).query)
            if path.endswith("/FrontList"):
                rows = rows_for_window(query["dateStart"][0], query["dateEnd"][0]) \
                    if rows_for_window else []
                return list_payload(rows)
            if path.endswith("/FrontDetail"):
                return details[query["id"][0]]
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
    def rows_for(*entries):
        """entries: (pid, day, meeting_type); a row is listed for any window containing day."""
        def rows(start, end):
            return [{"proceedingsId": pid, "date": day + "T00:00:00",
                     "meetingTypeName": meeting_type}
                    for pid, day, meeting_type in entries if start <= day <= end]
        return rows

    def test_is_qa_type_table(self):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        adapter = TxgQaAdapter(source, session=Mock(headers={}))
        for value in ("市政總質詢", "業務質詢", "各委員會審查議案",
                      "警消環衛業務質詢", "警消環衛委員會業務質詢",
                      "警消環衛 業務質詢", "警消環衛　業務質詢"):
            self.assertTrue(adapter._is_qa_type(value), value)
        for value in ("交通地政業務質詢", "財政經濟業務質詢",
                      "都發建設水利業務質詢", "教育文化業務質詢",
                      "民政業務質詢", "民政委員會業務質詢",
                      "業務質詢（改名）", "大會", ""):
            self.assertFalse(adapter._is_qa_type(value), value)

    def test_older_terms_police_committee_row_becomes_record(self):
        found = []
        for offset in range(20):
            today = date(2027, 1, 3) + timedelta(days=offset)
            source, adapter, _ = self.adapter(
                today, older_terms=True,
                rows_for_window=self.rows_for(
                    (POLICE_COMMITTEE_MEETING, "2021-11-05", "警消環衛業務質詢")),
                details={POLICE_COMMITTEE_MEETING: detail(POLICE_COMMITTEE_MEETING)})
            records, _ = adapter.fetch(source, None)
            found = [r for r in records if r["event_date"] == "2021-11-05"]
            if found:
                break
        self.assertEqual(len(found), 1)
        record = found[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["event_date"], "2021-11-05")
        self.assertEqual(record["case_number"],
                         "第3屆第6次定期會 警消環衛業務質詢")
        self.assertEqual(record["external_id"],
                         "txg-qa:" + POLICE_COMMITTEE_MEETING + ":0")
        self.assertTrue(record["official_url"].endswith(POLICE_COMMITTEE_MEETING))

    def test_second_term_police_committee_row_becomes_record(self):
        found = []
        for offset in range(20):
            today = date(2027, 1, 3) + timedelta(days=offset)
            source, adapter, _ = self.adapter(
                today, second_term=True,
                rows_for_window=self.rows_for(
                    (POLICE_COMMITTEE_MEETING, "2017-11-08", "警消環衛業務質詢")),
                details={POLICE_COMMITTEE_MEETING: detail(
                    POLICE_COMMITTEE_MEETING, session="第2屆第6次定期會")})
            records, _ = adapter.fetch(source, None)
            found = [r for r in records if r["event_date"] == "2017-11-08"]
            if found:
                break
        self.assertEqual(len(found), 1)
        record = found[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["event_date"], "2017-11-08")
        self.assertEqual(record["case_number"],
                         "第2屆第6次定期會 警消環衛業務質詢")
        self.assertEqual(record["external_id"],
                         "txg-qa:" + POLICE_COMMITTEE_MEETING + ":0")
        self.assertTrue(record["official_url"].endswith(POLICE_COMMITTEE_MEETING))

    def test_non_police_committee_rows_are_never_opened(self):
        entries = [(pid, "2021-11-{:02d}".format(day), meeting_type)
                   for (meeting_type, pid), day in
                   zip(EXCLUDED_TYPES.items(), (3, 6, 9, 10, 12))]
        entries.append(
            (POLICE_COMMITTEE_MEETING, "2021-11-05", "警消環衛業務質詢"))
        detail_ids = []
        for offset in range(20):
            today = date(2027, 1, 3) + timedelta(days=offset)
            source, adapter, urls = self.adapter(
                today, older_terms=True,
                rows_for_window=self.rows_for(*entries),
                details={POLICE_COMMITTEE_MEETING: detail(POLICE_COMMITTEE_MEETING)})
            adapter.fetch(source, None)
            detail_ids += self.detail_ids(urls)
        self.assertIn(POLICE_COMMITTEE_MEETING, detail_ids)
        for pid in EXCLUDED_TYPES.values():
            self.assertNotIn(pid, detail_ids)

    def test_blank_list_row_judged_by_detail_type(self):
        source, adapter, urls = self.adapter(
            date(2027, 1, 3),
            rows_for_window=self.rows_for((BLANK_MEETING, "2026-11-10", "")),
            details={BLANK_MEETING: detail(BLANK_MEETING, "交通地政業務質詢")})
        records, _ = adapter.fetch(source, None)
        self.assertIn(BLANK_MEETING, self.detail_ids(urls))
        self.assertFalse(any(BLANK_MEETING in r["external_id"] for r in records))

    def test_police_committee_with_only_fire_bureau_reply_gives_no_record(self):
        source, adapter, urls = self.adapter(
            date(2027, 1, 3),
            rows_for_window=self.rows_for(
                (FIRE_COMMITTEE_MEETING, "2026-11-10", "警消環衛業務質詢")),
            details={FIRE_COMMITTEE_MEETING: fire_detail(FIRE_COMMITTEE_MEETING)})
        records, _ = adapter.fetch(source, None)
        self.assertIn(FIRE_COMMITTEE_MEETING, self.detail_ids(urls))
        self.assertFalse(any(FIRE_COMMITTEE_MEETING in r["external_id"]
                             for r in records))

    def test_plenary_off_dropped_detail_gives_no_record(self):
        source, adapter, _ = self.adapter(
            date(2027, 1, 3), plenary=False,
            details={PLENARY_DETAIL_MEETING: detail(PLENARY_DETAIL_MEETING, "大會")})
        self.assertEqual(
            adapter._meeting_records(PLENARY_DETAIL_MEETING, "2021-11-05"), [])


class TxgQaCommitteeBusinessDocTests(unittest.TestCase):
    def test_probe_section_is_in_the_document(self):
        text = (ROOT / "docs/govintel/COUNCIL_PREP_SOURCES.md").read_text(
            encoding="utf-8")
        self.assertIn("### 臺中警消環衛業務質詢探測結果", text)


if __name__ == "__main__":
    unittest.main()
