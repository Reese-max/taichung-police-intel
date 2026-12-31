"""Tests for national/ntp_meeting.py and the N-COUNCIL-NWT-MTG-QA adapter.

All fixtures are invented text in the shape of ntpbook pages; no official
page text is stored here and no test touches the network.
"""
import copy
import importlib.util
import json
from pathlib import Path
import unittest
from datetime import date, timedelta
from unittest.mock import Mock, patch

import requests

from national.adapters.ntp_meeting_qa import (
    MEETING_QA_SOURCE_ID, NtpMeetingQaAdapter, meeting_qa_source)
from national.adapters.ntp_catalog import INDEX_URL
from national.loader import normalize
from national.ntp_meeting import (
    list_plenary_records, meeting_qa_records, paragraphs, transcript_date,
    transcript_text)
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

BOOK4 = "496a0400-7cf8-4d46-819b-32bbe1753a02"
BOOK3 = "189e4f45-e07f-4d1f-b2a7-267893a34844"
REC_A = "1fe86a82-deb8-4e2d-8cdd-b666262d4def"
REC_B = "4327eaf3-65a3-4095-9ea9-aac981e7d1bf"
VIEW_A = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
          "?cBookAgendaID=" + REC_A)
VIEW_B = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
          "?cBookAgendaID=" + REC_B)
AGENDA4 = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda?cBookMdslID=" + BOOK4)
AGENDA3 = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda?cBookMdslID=" + BOOK3)


def derived_source():
    return meeting_qa_source(copy.deepcopy(SOURCES["N-COUNCIL-NWT"]))


class ListPlenaryRecordsTests(unittest.TestCase):
    PAGE = """<html><body>
    <a href="/Home/BookAgenda/ViewExamRecord?bookAgendaID=59e7b62c-4da7-4179-8438-ca495af13742&examId=06">審查會</a>
    <table>
    <tr><td>115年9月16日</td><td>市政總質詢</td>
        <td><a href="/Home/BookAgenda/ViewRecord?cBookAgendaID=1FE86A82-DEB8-4E2D-8CDD-B666262D4DEF">會議紀錄</a></td></tr>
    <tr><td>115年8月20日</td><td>聯合業務報告及質詢</td>
        <td><a href="/Home/BookAgenda/ViewRecord?cBookAgendaID=4327eaf3-65a3-4095-9ea9-aac981e7d1bf">會議紀錄</a></td></tr>
    <tr><td>115年7月1日</td><td>重複</td>
        <td><a href="/Home/BookAgenda/ViewRecord?cBookAgendaID=4327eaf3-65a3-4095-9ea9-aac981e7d1bf">會議紀錄</a></td></tr>
    <tr><td>壞連結</td>
        <td><a href="/Home/BookAgenda/ViewRecord?cBookAgendaID=not-a-guid">會議紀錄</a></td></tr>
    <tr><td>別站</td>
        <td><a href="https://example.com/Home/BookAgenda/ViewRecord?cBookAgendaID=1fe86a82-deb8-4e2d-8cdd-b666262d4def">會議紀錄</a></td></tr>
    </table></body></html>"""

    def test_lists_only_valid_plenary_links(self):
        results = list_plenary_records(self.PAGE)
        self.assertEqual(len(results), 2)
        self.assertEqual(results[0]["agenda_id"], REC_A)
        self.assertEqual(results[0]["url"], VIEW_A)
        self.assertEqual(results[0]["date"], "2026-09-16")
        self.assertEqual(results[0]["meeting_type"], "市政總質詢")
        self.assertEqual(results[1]["agenda_id"], REC_B)
        self.assertEqual(results[1]["date"], "2026-08-20")
        self.assertEqual(results[1]["meeting_type"], "業務質詢")

    def test_rejects_non_str(self):
        with self.assertRaises(ValueError):
            list_plenary_records(None)
        with self.assertRaises(ValueError):
            list_plenary_records(3)


class TranscriptTests(unittest.TestCase):
    def test_transcript_text_strips_markup(self):
        page = ("<html><head><style>body{color:red}</style>"
                "<script>var x=1;</script></head><body><!--c-->"
                "<div><p>第一段<br>第二段</p><p>第三段 &amp; 註</p>"
                "</div></body></html>")
        text = transcript_text(page)
        self.assertNotIn("<", text)
        self.assertNotIn("var x", text)
        self.assertIn("第一段\n第二段\n第三段 & 註", text)

    def test_date_before_first_marker(self):
        self.assertEqual(
            transcript_date("中華民國115年9月16日。主 席：開會。"),
            "2026-09-16")
        self.assertEqual(
            transcript_date("115 年 9 月 16 日主 席：開會。"),
            "2026-09-16")
        self.assertEqual(
            transcript_date("１１５年９月１６日。主 席：開會。"),
            "2026-09-16")

    def test_date_inside_speech_is_ignored(self):
        text = "主 席：今天是中華民國115年9月16日，開會。"
        self.assertIsNone(transcript_date(text))


class MeetingQaRecordsTests(unittest.TestCase):
    def test_pairs_councilor_question_with_police_answer(self):
        text = ("市政總質詢。中華民國115年9月16日。"
                "主 席：現在開會，請議員發言。"
                "林議員小春：請問警察局，行人穿越道的安全要怎麼改善？"
                "行人應該走在斑馬線上對不對？"
                "方局長仰寧：行人穿越道是行人優先通行的地方，"
                "本局會加強取締並檢討標線設置。")
        records = meeting_qa_records(
            text, REC_A, "2026-09-16", "第4屆第8次定期會", "市政總質詢")
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["external_id"], "ntp-mtg:" + REC_A + ":1")
        self.assertEqual(record["proposer"], "林小春")
        self.assertEqual(record["authority"], "警察局方局長仰寧")
        self.assertEqual(record["case_number"], "第4屆第8次定期會 市政總質詢")
        self.assertEqual(record["event_date"], "2026-09-16")
        self.assertEqual(record["official_url"], VIEW_A)
        self.assertLessEqual(len(record["title"].split("：", 1)[-1]), 120)
        self.assertLessEqual(len(record["outcome"]), 120)
        normalize(derived_source(), record)

    def test_other_bureau_chief_answer_is_not_paired(self):
        text = ("中華民國115年9月16日。主 席：現在開會。"
                "林議員小春：請問交通局，行人穿越道的安全要怎麼改善？"
                "行人應該走在斑馬線上對不對？"
                "鍾局長小明：交通局會檢討行人穿越道的標線與號誌設置。")
        retracted = []
        records = meeting_qa_records(
            text, REC_A, "2026-09-16", "第4屆第8次定期會", "業務質詢",
            retracted=retracted)
        self.assertEqual(records, [])
        self.assertFalse(any(
            "交通局會檢討" in (record["outcome"] or "") for record in records))

    def test_same_surname_chiefs_only_fully_named_one_is_police(self):
        text = ("中華民國115年9月16日。列席：警察局局長王小明。"
                "主 席：請警察局王局長說明。"
                "林議員小春：請問警察局治安如何改善？警力是否足夠？"
                "王局長小明：本局會加強巡邏並補足基層警力，維護治安。"
                "黃議員大花：請問工務局道路修繕進度如何？會不會延期？"
                "王局長大明：道路工程依期程進行中，不會延期完工。")
        labels = [turn["speaker"] for turn in paragraphs(text)]
        self.assertIn("警察局王局長小明", labels)
        self.assertIn("王局長大明", labels)
        self.assertNotIn("警察局王局長大明", labels)
        records = meeting_qa_records(
            text, REC_A, "2026-09-16", "第4屆第8次定期會", "市政總質詢")
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["authority"], "警察局王局長小明")

    def test_compound_surname_and_latin_name(self):
        text = ("中華民國115年9月16日。"
                "張廖議員小明：請問警察局詐騙案件增加了多少？如何防制？"
                "方局長仰寧：詐騙案件較去年同期下降，本局持續打詐。"
                "宋議員小蘭Nikar．Falong：請問警察局毒品查緝成效如何？請說明。"
                "方局長仰寧：本局查緝毒品向上溯源，查獲多起藥頭案件。")
        records = meeting_qa_records(
            text, REC_A, "2026-09-16", "第4屆第8次定期會", "市政總質詢")
        self.assertEqual(
            {record["proposer"] for record in records}, {"張廖小明", "宋小蘭"})
        for record in records:
            normalize(derived_source(), record)

    def test_half_width_colon_marks_speaker(self):
        text = ("中華民國115年9月16日。"
                "林議員小春:請問警察局行人穿越道安全如何改善？行人呢？"
                "方局長仰寧:行人穿越道由本局加強取締並檢討標線。")
        records = meeting_qa_records(
            text, REC_A, "2026-09-16", "第4屆第8次定期會", "市政總質詢")
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["proposer"], "林小春")

    def test_off_topic_police_reply_is_not_stored(self):
        text = ("中華民國115年9月16日。主 席：現在開會。"
                "林議員小春：請問警察局，警力缺額有多少？請儘速補足警力。"
                "方局長仰寧：本局今年查緝毒品案件成效良好，向上溯源查獲藥頭。")
        retracted = []
        records = meeting_qa_records(
            text, REC_A, "2026-09-16", "第4屆第8次定期會", "市政總質詢",
            retracted=retracted)
        self.assertFalse(any(
            record["outcome"] and "毒品" in record["outcome"]
            for record in records))
        self.assertIn("ntp-mtg:" + REC_A + ":1", retracted)


class MeetingQaSourceTests(unittest.TestCase):
    def test_derives_registry_row(self):
        row = SOURCES["N-COUNCIL-NWT"]
        before = copy.deepcopy(row)
        source = meeting_qa_source(row)
        self.assertEqual(source["national_source_id"], MEETING_QA_SOURCE_ID)
        self.assertEqual(source["endpoints"], [INDEX_URL])
        self.assertEqual(source["allowed_hosts"],
                         ["https://ntpbook.ntp.gov.tw"])
        self.assertEqual(source["scope"],
                         {"jurisdiction": "新北市", "refresh_days": 1})
        self.assertIn("proposer", source["public_fields"])
        self.assertIn("outcome", source["public_fields"])
        self.assertEqual(row, before)

    def test_rejects_other_rows(self):
        with self.assertRaises(ValueError):
            meeting_qa_source(SOURCES["N-COUNCIL-TXG"])
        with self.assertRaises(ValueError):
            meeting_qa_source(None)


EXCHANGE = ("主 席：開會，請議員發言。"
            "林議員小春：請問警察局行人穿越道安全如何改善？行人呢？"
            "方局長仰寧：行人穿越道由本局加強取締並檢討標線設置。")


def record_page(body, date_line="中華民國115年9月16日"):
    return ("<html><body><div class='record'><p>會議紀錄</p><p>" + date_line
            + "</p><p>" + body + "</p></div></body></html>")


def agenda_page(entries):
    rows = "".join(
        "<tr><td>" + day + "</td><td>" + mtype + "</td><td>"
        + "<a href=\"/Home/BookAgenda/ViewRecord?cBookAgendaID=" + guid
        + "\">會議紀錄</a></td></tr>"
        for day, mtype, guid in entries)
    return "<html><body><table>" + rows + "</table></body></html>"


def roc(year, month, day):
    return str(year - 1911) + "年" + str(month) + "月" + str(day) + "日"


class NtpMeetingQaAdapterTests(unittest.TestCase):
    INDEX = ("<html><body>"
             "<a href=\"/Home/BookAgenda?cBookMdslID=" + BOOK4
             + "\">第4屆第8次定期會</a>"
             "<a href=\"/Home/BookAgenda?cBookMdslID=" + BOOK3
             + "\">第3屆第5次定期會</a></body></html>")

    def adapter(self, pages, *, today=None, stored_outcomes=None,
                stored_titles=None):
        source = derived_source()
        adapter = NtpMeetingQaAdapter(
            source, session=Mock(headers={}), today=today,
            stored_outcomes=stored_outcomes, stored_titles=stored_titles)
        urls = []

        def respond(url, *, max_bytes, **kwargs):
            urls.append(url)
            value = pages[url]
            if isinstance(value, Exception):
                raise value
            return Mock(content=value.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, urls

    def basic_pages(self):
        return {
            INDEX_URL: self.INDEX,
            AGENDA4: agenda_page([
                (roc(2026, 9, 16), "市政總質詢", REC_A),
                (roc(2026, 8, 20), "市政總質詢", REC_B),
            ]),
            VIEW_A: record_page(EXCHANGE),
            VIEW_B: record_page(EXCHANGE, date_line="中華民國115年8月20日"),
        }

    def test_fetch_emits_council_qa_record(self):
        source, adapter, urls = self.adapter(self.basic_pages())
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 2)
        for record in records:
            self.assertEqual(record["kind"], "council_qa")
            normalize(source, record)
        self.assertEqual(records[0]["event_date"], "2026-09-16")
        self.assertEqual(records[0]["case_number"],
                         "第4屆第8次定期會 市政總質詢")
        self.assertEqual(adapter.base_records, 6)

    def test_third_term_book_is_not_opened(self):
        source, adapter, urls = self.adapter(self.basic_pages())
        adapter.fetch(source, None)
        self.assertNotIn(AGENDA3, urls)
        self.assertIn(AGENDA4, urls)

    def test_failing_transcript_does_not_lose_others(self):
        pages = self.basic_pages()
        pages[VIEW_B] = requests.ConnectionError("down")
        source, adapter, _ = self.adapter(pages)
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual([r["event_date"] for r in records], ["2026-09-16"])
        self.assertTrue(any("transcript fetch failed" in warning
                            for warning in adapter.warnings))

    def test_undated_meeting_is_skipped_with_warning(self):
        pages = self.basic_pages()
        pages[VIEW_B] = record_page(EXCHANGE, date_line="第8次定期會")
        pages[AGENDA4] = agenda_page([
            (roc(2026, 9, 16), "市政總質詢", REC_A),
            ("日期未定", "市政總質詢", REC_B),
        ])
        source, adapter, _ = self.adapter(pages)
        records, _ = adapter.fetch(source, None)
        self.assertEqual([r["event_date"] for r in records], ["2026-09-16"])
        self.assertTrue(any("skipped undated meeting" in warning
                            for warning in adapter.warnings))
        self.assertEqual(adapter.base_records, 6)

    def test_stale_ids_only_for_reread_meeting(self):
        source, adapter, _ = self.adapter(
            self.basic_pages(),
            stored_outcomes=[("ntp-mtg:" + REC_A + ":9", "曾經的答復"),
                             ("ntp-mtg:" + "0" * 8 + "-0000-0000-0000-"
                              + "0" * 12 + ":0", "別場的答復")])
        records, _ = adapter.fetch(source, None)
        self.assertIn("ntp-mtg:" + REC_A + ":9", adapter.retracted_ids)
        other_id = ("ntp-mtg:" + "0" * 8 + "-0000-0000-0000-" + "0" * 12
                    + ":0")
        self.assertNotIn(other_id, adapter.retracted_ids)

    def test_rotation_picks_different_older_meetings(self):
        count = 80
        entries = []
        pages = {INDEX_URL: self.INDEX}
        for index in range(count):
            guid = "%08d-aaaa-4bbb-8ccc-%012d" % (index, index)
            day = date(2026, 9, 30) - timedelta(days=index)
            entries.append((roc(day.year, day.month, day.day),
                            "市政總質詢", guid))
            url = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
                   "?cBookAgendaID=" + guid)
            pages[url] = record_page("主 席：開會，本日無質詢事項。")
        pages[AGENDA4] = agenda_page(entries)

        def read(today):
            source, adapter, urls = self.adapter(pages, today=today)
            adapter.fetch(source, None)
            return {url for url in urls if "/ViewRecord" in url}

        day1 = read(date(2026, 12, 30))
        day2 = read(date(2026, 12, 31))
        self.assertTrue(day1 and day2)
        self.assertNotEqual(day1, day2)
        self.assertTrue(day1 - day2)
        self.assertTrue(day2 - day1)

    def test_resume_cursor_is_rejected(self):
        source, adapter, _ = self.adapter(self.basic_pages())
        with self.assertRaises(ValueError):
            adapter.fetch(source, "x")


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_ntp_mtg_qa", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class SyncCliTests(unittest.TestCase):
    def test_registered_and_not_paused(self):
        cli = load_cli()
        self.assertEqual(
            cli.SOURCE_ADAPTERS["N-COUNCIL-NWT-MTG-QA"], "ntp_mtg_qa")
        self.assertIs(cli.ADAPTERS["ntp_mtg_qa"], NtpMeetingQaAdapter)
        self.assertNotIn("N-COUNCIL-NWT-MTG-QA", cli.PAUSED_SOURCES)
        self.assertIn("N-COUNCIL-NWT-QA", cli.PAUSED_SOURCES)


if __name__ == "__main__":
    unittest.main()
