import contextlib
import copy
import importlib.util
import io
import json
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import Mock, patch

import requests

from national.loader import normalize
from national.ntp_record import (
    list_record_links,
    police_chief_names,
    record_qa_records,
    transcript_date,
    transcript_text,
    transcript_turns,
)
from national.adapters.ntp_record import (
    INDEX_URL,
    NtpRecordAdapter,
    record_source,
)
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
NWT = SOURCES["N-COUNCIL-NWT"]

G1 = "1fe86a82-deb8-4e2d-8cdd-b666262d4def"
REC_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
           "?cBookAgendaID=" + G1)

# Short fixtures copying the real tag structure: a table row per meeting and
# one <td> label cell plus one ParaDesc text cell per transcript turn.
AGENDA_PAGE = """<html><body><table id="table_AVRecM">
<tr><td style="width: 96px; text-align: center;">115-09-16</td>
<td style="width: 55px; text-align: center;">三</td><td></td>
<td style="width: 170px;" data-voxel-type='ampm'>市政總質詢</td>
<td style="width: 170px;" data-voxel-type='ampm'>市政總質詢</td>
<td><p><a href="https://ntpbook.ntp.gov.tw/Mam/BookAgendaAnnex/202609/fce66f88-0f90-435b-8977-12318eb2b9e2.pdf">摘要紀錄</a></p></td>
<td style="width: 84px;text-align: center;"><a href="/Home/BookAgenda/ViewRecord?cBookAgendaID=1FE86A82-DEB8-4E2D-8CDD-B666262D4DEF&amp;foo=1" class="ui-btn">會議紀錄</a></td>
<td><p><a href="/Home/BookRundownA?cBookAgendaID=1fe86a82-deb8-4e2d-8cdd-b666262d4def">影音紀錄</a></p></td></tr>
<tr><td>115-09-17</td><td>四</td><td></td><td>市政總質詢</td><td></td><td></td>
<td><a href="/Home/BookAgenda/ViewRecord?cBookAgendaID=1fe86a82-deb8-4e2d-8cdd-b666262d4def">會議紀錄</a></td><td></td></tr>
<tr><td>115-09-18</td><td>五</td><td></td><td>委員會議案審查</td><td></td><td></td>
<td><a href="/Home/BookAgenda/ViewExamRecord?bookAgendaID=59e7b62c-4da7-4179-8438-ca495af13742&amp;examId=06">會議紀錄</a></td><td></td></tr>
<tr><td>115-09-19</td><td>六</td><td></td><td>業務質詢</td><td></td><td></td>
<td><a href="/Home/BookAgenda/ViewRecord?cBookAgendaID=not-a-guid">會議紀錄</a></td><td></td></tr>
<tr><td>115-09-20</td><td>日</td><td></td><td>市政總質詢</td><td></td><td></td>
<td><a href="https://example.com/Home/BookAgenda/ViewRecord?cBookAgendaID=4327eaf3-65a3-4095-9ea9-aac981e7d1bf">會議紀錄</a></td><td></td></tr>
<tr><td>115-09-21</td><td>一</td><td></td><td>市政總質詢</td><td></td><td></td>
<td><a href="/Mam/BookAgendaAnnex/202609/4327eaf3-65a3-4095-9ea9-aac981e7d1bf.pdf">紀錄</a></td><td></td></tr>
</table></body></html>"""


def transcript_page(body):
    return ('<html><body><h6>第4屆第8次定期會會議紀錄</h6>'
            '<table id="table_AVRec">' + body + '</table></body></html>')


def turn(label, text):
    return ('<tr><td style="white-space: nowrap;" valign="top">' + label
            + '：</td><td data-voxel-avrecb="ParaDesc">' + text + '</td></tr>')


QUESTION = "請問警察局行人穿越道的取締標準為何，如何認定要開單？"
ANSWER = "行人穿越道，是，各類的行人穿越道都依規定執法取締。"
QUESTION2 = "那警察局監視器的布建進度到哪裡了？"
ANSWER2 = "今年已完成八成的建置目標，明年會全部完成。"

MEETING = {"agenda_id": G1, "session_label": "第4屆第8次定期會",
           "title": "115-09-16三市政總質詢市政總質詢摘要紀錄會議紀錄影音紀錄",
           "event_date": "2026-09-16", "url": REC_URL}


class NtpRecordLinksTests(unittest.TestCase):
    def test_viewrecord_links_row_title_date_url(self):
        links = list_record_links(AGENDA_PAGE)
        self.assertEqual(len(links), 1)
        link = links[0]
        self.assertEqual(link["agenda_id"], G1)
        self.assertIn("市政總質詢", link["title"])
        self.assertEqual(link["event_date"], "2026-09-16")
        self.assertEqual(link["url"], REC_URL)

    def test_no_links(self):
        self.assertEqual(list_record_links("<html><body>無</body></html>"), [])


class NtpRecordDateTests(unittest.TestCase):
    def test_dates(self):
        self.assertEqual(transcript_date("中華民國115年9月16日"), "2026-09-16")
        self.assertEqual(transcript_date("民國 115 年 9 月 16 日"), "2026-09-16")
        self.assertEqual(transcript_date("中華民國１１５年９月１６日"), "2026-09-16")
        self.assertEqual(transcript_date("民國一百十五年十月十日"), "2026-10-10")
        self.assertEqual(transcript_date("中華民國一百十五年九月十六日"), "2026-09-16")
        self.assertIsNone(transcript_date("民國115年13月16日"))
        self.assertIsNone(transcript_date("沒有日期"))
        self.assertIsNone(transcript_date("第4屆第8次定期會115年09月16日會議紀錄"))


class NtpRecordQaTests(unittest.TestCase):
    def test_single_qa_every_field(self):
        page = transcript_page(
            "<tr><td>出席</td><td>警察局局長方仰寧</td></tr>"
            + turn("主　　　席", "宣布開議。")
            + turn("林議員國春", QUESTION)
            + turn("方局長仰寧", ANSWER))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertTrue(record["external_id"].startswith("ntp-rec:" + G1 + ":"))
        self.assertEqual(record["title"], "林國春議員問警察局：" + QUESTION)
        self.assertEqual(record["case_number"], "第4屆第8次定期會 市政總質詢")
        self.assertEqual(record["event_date"], "2026-09-16")
        self.assertEqual(record["proposer"], "林國春")
        self.assertEqual(record["authority"], "警察局方局長仰寧")
        self.assertEqual(record["outcome"], ANSWER)
        self.assertEqual(record["official_url"], REC_URL)

    def test_confirmed_chief_without_attendance(self):
        page = transcript_page(
            turn("主 席", "宣布開議。")
            + turn("林議員國春", QUESTION)
            + turn("方局長仰寧", ANSWER))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["authority"], "警察局方局長仰寧")
        old = dict(MEETING, event_date="2026-01-10")
        self.assertEqual(record_qa_records(old, page), [])

    def test_fire_chief_not_police(self):
        page = transcript_page(
            "<tr><td>出席</td><td>消防局局長陳國忠</td></tr>"
            + turn("林議員國春", "消防車輛老舊更新的期程為何？")
            + turn("陳局長國忠", "目前已編列預算分三年汰換完成，經費無虞。"))
        self.assertEqual(record_qa_records(MEETING, page), [])

    def test_other_bureau_boundary_keeps_police_pair(self):
        page = transcript_page(
            "<tr><td>出席</td><td>消防局局長陳國忠、警察局局長方仰寧</td></tr>"
            + turn("林議員國春", "消防車輛老舊更新的期程為何？")
            + turn("陳局長國忠", "目前已編列預算分三年汰換完成，經費無虞。")
            + turn("林議員國春", QUESTION2)
            + turn("方局長仰寧", ANSWER2))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["title"], "林國春議員問警察局：" + QUESTION2)
        self.assertEqual(records[0]["outcome"], ANSWER2)

    def test_two_councilors_compound_and_latin_names(self):
        page = transcript_page(
            "<tr><td>出席</td><td>警察局局長方仰寧</td></tr>"
            + turn("歐陽議員小蓮", "請問警察局巡邏密度能不能再提高一些？")
            + turn("方局長仰寧", "會再增加熱點時段的巡邏班次並檢討成效。")
            + turn("馬議員見Lahuy．Ipin",
                   "像林議員國春：這樣的問法本席也想問，原住民區域警力夠嗎？")
            + turn("方局長仰寧", "已經針對原住民區域增加警力配置十五人。"))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 2)
        self.assertEqual(records[0]["proposer"], "歐陽小蓮")
        self.assertEqual(records[1]["proposer"], "馬見Lahuy．Ipin")
        self.assertIn("原住民區域警力", records[1]["title"])
        # The mid-sentence 林議員國春： is quoted speech, not a speaker label.
        self.assertNotIn("林國春", [record["proposer"] for record in records])

    def test_excerpt_limit_and_normalize(self):
        question = "請問警察局" + "關於行人安全的執法" * 30 + "？"
        answer = "警察局已經" + "依規定加強取締與宣導" * 30 + "。"
        page = transcript_page(
            "<tr><td>出席</td><td>警察局局長方仰寧</td></tr>"
            + turn("林議員國春", question)
            + turn("方局長仰寧", answer))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertLessEqual(len(record["title"].split("：", 1)[-1]), 120)
        self.assertLessEqual(len(record["outcome"]), 120)
        for item in records:
            normalize(record_source(copy.deepcopy(NWT)), item)

    def test_case_number_variants(self):
        page = transcript_page(
            "<tr><td>出席</td><td>警察局局長方仰寧</td></tr>"
            + turn("林議員國春", QUESTION)
            + turn("方局長仰寧", ANSWER))
        meeting = dict(MEETING)
        record = record_qa_records(meeting, page)[0]
        self.assertEqual(record["case_number"], "第4屆第8次定期會 市政總質詢")
        meeting["title"] = "115-08-20四一至六審各機關聯合業務報告及質詢摘要紀錄會議紀錄"
        record = record_qa_records(meeting, page)[0]
        self.assertEqual(record["case_number"], "第4屆第8次定期會 業務質詢")
        meeting["title"] = "115-09-01市長施政報告"
        record = record_qa_records(meeting, page)[0]
        self.assertEqual(record["case_number"], "第4屆第8次定期會")

    def test_no_date_returns_empty(self):
        page = transcript_page(
            "<tr><td>出席</td><td>警察局局長方仰寧</td></tr>"
            + turn("林議員國春", QUESTION)
            + turn("方局長仰寧", ANSWER))
        meeting = dict(MEETING, event_date=None)
        self.assertEqual(record_qa_records(meeting, page), [])


class NtpRecordAdapterTests(unittest.TestCase):
    BOOK8 = "496a0400-7cf8-4d46-819b-32bbe1753a02"
    BOOK7 = "b8947ba9-4a7d-4b61-b855-67aad413e924"
    BOOK6 = "23fbccb1-8d15-4f9c-8287-dfd58746eb2f"
    BOOK5 = "f684b6c6-77ec-4ca5-9275-d40ba6a62825"
    BOOK4 = "e8827541-568b-45f0-9734-b23e7b013cb3"
    TMP10 = "a04c0666-69d8-4a20-ad3c-0cf70c017ba4"

    def index_page(self):
        return """<html><body><div id="div_BookMdsl"><div class="list-group">
<a href="/Home/BookAgenda?cBookMdslID=%s"><p class="list-group-item-text">第4屆第8次定期會</p></a>
<a href="/Home/BookAgenda?cBookMdslID=%s"><p class="list-group-item-text">第4屆第10次臨時會</p></a>
<a href="/Home/BookAgenda?cBookMdslID=%s"><p class="list-group-item-text">第4屆第7次定期會</p></a>
<a href="/Home/BookAgenda?cBookMdslID=%s"><p class="list-group-item-text">第4屆第6次定期會</p></a>
<a href="/Home/BookAgenda?cBookMdslID=%s"><p class="list-group-item-text">第4屆第5次定期會</p></a>
<a href="/Home/BookAgenda?cBookMdslID=%s"><p class="list-group-item-text">第4屆第4次定期會</p></a>
</div></div></body></html>""" % (
            self.BOOK8, self.TMP10, self.BOOK7, self.BOOK6, self.BOOK5, self.BOOK4)

    def agenda_url(self, book_id):
        return ("https://ntpbook.ntp.gov.tw/Home/BookAgenda?cBookMdslID="
                + book_id)

    def agenda_page(self, meetings):
        rows = ""
        urls = []
        for i, (md, name) in enumerate(meetings):
            agenda_id = "%08x-deb8-4e2d-8cdd-b666262d4def" % self._next_id
            self._next_id += 1
            urls.append((name, "https://ntpbook.ntp.gov.tw"
                        "/Home/BookAgenda/ViewRecord?cBookAgendaID=" + agenda_id))
            rows += ("<tr><td>" + md + "</td><td>三</td><td></td>"
                     "<td>" + name + "</td><td></td><td></td>"
                     '<td><a href="/Home/BookAgenda/ViewRecord?cBookAgendaID='
                     + agenda_id + '">會議紀錄</a></td><td></td></tr>')
        return "<html><body><table>" + rows + "</table></body></html>", urls

    def transcript(self, councilor="林議員國春"):
        return transcript_page(
            "<tr><td>出席</td><td>警察局局長方仰寧</td></tr>"
            + turn("主　　　席", "宣布開議。")
            + turn(councilor, QUESTION)
            + turn("方局長仰寧", ANSWER))

    def adapter(self, today=None, pages=None, failing=None):
        source = record_source(copy.deepcopy(NWT))
        adapter = NtpRecordAdapter(source, session=Mock(headers={}), today=today)
        adapter.MAX_BOOKS = 4
        failing = failing or set()

        def respond(url, *, max_bytes, **kwargs):
            if url in failing:
                raise requests.ConnectionError("refused")
            return Mock(content=pages[url].encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    def page_urls(self, mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def build_pages(self):
        self._next_id = 1
        pages = {INDEX_URL: self.index_page()}
        self.transcripts = []
        for book_id, meetings in [
            (self.BOOK8, [("115-09-16", "市政總質詢"), ("115-09-17", "委員會議案審查")]),
            (self.BOOK7, [("115-06-03", "市政總質詢")]),
            (self.BOOK6, [("115-03-11", "市政總質詢")]),
            (self.BOOK5, [("114-12-10", "業務質詢")]),
            (self.BOOK4, [("114-09-10", "市政總質詢")]),
            (self.TMP10, [("115-11-05", "市政總質詢")]),
        ]:
            page, urls = self.agenda_page(meetings)
            pages[self.agenda_url(book_id)] = page
            for name, url in urls:
                if "質詢" not in name:
                    continue
                pages[url] = self.transcript()
                if book_id not in (self.BOOK4, self.TMP10):
                    self.transcripts.append(url)
        return pages

    def test_only_four_newest_regular_sessions_and_qa_titles(self):
        pages = self.build_pages()
        source, adapter, mock_response = self.adapter(pages=pages)
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        opened = self.page_urls(mock_response)
        self.assertEqual(opened[0], INDEX_URL)
        agenda_reads = [url for url in opened if "cBookMdslID" in url]
        self.assertEqual(set(agenda_reads), {
            self.agenda_url(self.BOOK8), self.agenda_url(self.BOOK7),
            self.agenda_url(self.BOOK6), self.agenda_url(self.BOOK5)})
        transcript_reads = [url for url in opened if "ViewRecord" in url]
        self.assertEqual(len(transcript_reads), 4)
        self.assertNotIn(self.agenda_url(self.TMP10), opened)
        self.assertNotIn(self.agenda_url(self.BOOK4), opened)
        self.assertEqual(len(records), 4)
        self.assertEqual(adapter.base_records, 4)
        self.assertIn("NTP transcripts read: 4 of 4; police Q&A: 4; "
                      "without an identified police chief: 0", adapter.warnings)

    def test_other_session_type_never_borrows_regular_name(self):
        # A 臨時會 link sitting right after a 定期會 heading must not borrow
        # that heading: its own label names another meeting type, so the
        # surrounding-markup fallback is skipped and the book is dropped.
        rec_url = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
                   "?cBookAgendaID=" + G1)
        pages = {
            INDEX_URL: """<html><body><div class="list-group">
<a href="/Home/BookAgenda?cBookMdslID=%s">會議日程</a>第4屆第8次定期會
<a href="/Home/BookAgenda?cBookMdslID=%s">第4屆第10次臨時會</a>
<a href="/Home/BookAgenda?cBookMdslID=%s">第4屆成立大會</a>
</div></body></html>""" % (self.BOOK8, self.TMP10, self.BOOK7),
            self.agenda_url(self.BOOK8):
                "<html><body><table><tr><td>115-09-16</td><td>三</td><td></td>"
                "<td>市政總質詢</td><td></td><td></td>"
                '<td><a href="/Home/BookAgenda/ViewRecord?cBookAgendaID='
                + G1 + '">會議紀錄</a></td><td></td></tr></table></body></html>',
            rec_url: self.transcript(),
        }
        source, adapter, mock_response = self.adapter(pages=pages)
        records, _ = adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertIn(self.agenda_url(self.BOOK8), opened)
        self.assertNotIn(self.agenda_url(self.TMP10), opened)
        self.assertNotIn(self.agenda_url(self.BOOK7), opened)
        self.assertEqual(len(records), 1)

    def test_rotation_covers_all_transcripts(self):
        pages = self.build_pages()
        read_all = []
        for ordinal in (738000, 738001, 738002):
            source, adapter, mock_response = self.adapter(
                today=date.fromordinal(ordinal), pages=pages)
            with patch.object(NtpRecordAdapter, "NEWEST", 1), \
                    patch.object(NtpRecordAdapter, "ROTATION", 1):
                adapter.fetch(source, None)
            read_all.extend(url for url in self.page_urls(mock_response)
                            if "ViewRecord" in url)
        self.assertEqual(set(read_all), set(self.transcripts))

    def test_failing_transcript_warns_and_keeps_others(self):
        pages = self.build_pages()
        broken = self.transcripts[0]
        source, adapter, _ = self.adapter(pages=pages, failing={broken})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 3)
        self.assertTrue(any(broken in warning and "ConnectionError" in warning
                            for warning in adapter.warnings))
        self.assertIn("NTP transcripts read: 3 of 4; police Q&A: 3; "
                      "without an identified police chief: 0", adapter.warnings)

    def test_cursor_and_today_validation(self):
        source = record_source(copy.deepcopy(NWT))
        adapter = NtpRecordAdapter(source, session=Mock(headers={}))
        with self.assertRaises(ValueError):
            adapter.fetch(source, "cursor")
        with self.assertRaises(ValueError):
            NtpRecordAdapter(source, session=Mock(headers={}),
                             today="2026-12-31")


class NationalSyncNtpRecordTests(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location(
            "national_sync_ntp_record",
            Path(ROOT) / "scripts/national-sync.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        self.cli = module

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"ntp_rec": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-COUNCIL-NWT-REC": "ntp_rec"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-NWT-REC", "status": "OK",
                    "exit_code": 0, "warnings": []}), \
                patch.dict(self.cli.os.environ,
                           {"NATIONAL_RUNNER": NWT["runner"]}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor

    def test_rec_source_maps_to_adapter_with_only_today(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-NWT-REC", "--dry-run"])
        self.assertEqual(code, 0)
        kwargs = constructor.call_args.kwargs
        self.assertEqual(set(kwargs), {"today", "older_terms", "second_term"})
        self.assertIs(type(kwargs["today"]), date)
        self.assertNotIn("N-COUNCIL-NWT-REC", self.cli.PAUSED_SOURCES)
        self.assertIn("N-COUNCIL-NWT-QA", self.cli.PAUSED_SOURCES)
        self.assertIs(self.cli.ADAPTERS["ntp_rec"], NtpRecordAdapter)


if __name__ == "__main__":
    unittest.main()
