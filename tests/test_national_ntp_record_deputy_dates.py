"""Deputy-chief replies and agenda-row dates: a sitting answered by a proven
警察局副局長 stores its Q&A, and the agenda-row date always wins over a date
quoted inside speech — in every council term."""
import copy
import json
import unittest
from unittest.mock import Mock, patch

import requests

from national.ntp_record import (
    police_deputy_names,
    record_qa_records,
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

BOOK = "f684b6c6-77ec-4ca5-9275-d40ba6a62825"
G1 = "826db7db-0172-4a7d-bdc1-3666d9147960"
REC1 = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
        "?cBookAgendaID=" + G1)
PDF1 = ("https://ntpbook.ntp.gov.tw/Mam/BookAgendaAnnex/202505/"
        "921ef5f3-138d-42f6-bb07-5dd6b49f228a.pdf")

QUESTION = "請問警察局行人穿越道的取締標準為何，如何認定要開單？"
ANSWER = "行人穿越道，是，各類的行人穿越道都依規定執法取締。"


def row(date, name, agenda_id, pdf=None):
    pdf_cell = ("<td><p><a href=\"" + pdf + "\">摘要紀錄</a></p></td>"
                if pdf else "<td></td>")
    return ("<tr><td>" + date + "</td><td>三</td><td></td><td>" + name
            + "</td><td></td>" + pdf_cell
            + "<td><a href=\"/Home/BookAgenda/ViewRecord?cBookAgendaID="
            + agenda_id + "\">會議紀錄</a></td><td></td></tr>")


def transcript_page(body):
    return ('<html><body><h6>第4屆第5次定期會會議紀錄</h6>'
            '<table id="table_AVRec">' + body + '</table></body></html>')


def turn(label, text):
    return ('<tr><td style="white-space: nowrap;" valign="top">' + label
            + '：</td><td data-voxel-avrecb="ParaDesc">' + text + '</td></tr>')


MEETING = {"agenda_id": G1, "session_label": "第4屆第5次定期會",
           "title": "114-05-07三業務質詢摘要紀錄會議紀錄",
           "event_date": "2025-05-07", "url": REC1}


class NtpRecordDeputyNameTests(unittest.TestCase):
    def test_attendance_proves_deputy(self):
        self.assertEqual(
            police_deputy_names("江副局長振茂：是。", "警察局副局長江振茂"),
            {"江振茂"})

    def test_attendance_with_spaces_and_colon_variants(self):
        self.assertEqual(
            police_deputy_names("江副局長振茂：是。", "警察局 副局長 江振茂"),
            {"江振茂"})
        self.assertEqual(
            police_deputy_names("江副局長振茂:是。", "警察局副局長江振茂"),
            {"江振茂"})

    def test_label_form_proof_and_compound_surname(self):
        self.assertEqual(
            police_deputy_names("江副局長振茂：是。", "警察局江副局長振茂"),
            {"江振茂"})
        self.assertEqual(
            police_deputy_names("歐陽副局長小蓮：是。", "警察局副局長歐陽小蓮"),
            {"歐陽小蓮"})

    def test_unproven_and_attendance_only(self):
        self.assertEqual(police_deputy_names("江副局長振茂：是。"), set())
        self.assertEqual(
            police_deputy_names("江副局長振茂：是。", "消防局副局長江振茂"), set())
        self.assertEqual(
            police_deputy_names("主席：開會。", "警察局副局長江振茂"), set())

    def test_prefix_name_keeps_longer(self):
        text = "江副局長振：甲。江副局長振茂：乙。"
        self.assertEqual(
            police_deputy_names(text, "警察局副局長江振茂"), {"江振茂"})

    def test_non_str_arguments(self):
        for bad in (None, 5):
            with self.assertRaises(ValueError):
                police_deputy_names(bad)
            with self.assertRaises(ValueError):
                police_deputy_names("江副局長振茂：是。", bad)


class NtpRecordDeputyQaTests(unittest.TestCase):
    def page(self, answer_label="江副局長振茂"):
        return transcript_page(
            turn("主　　　席", "宣布開議。")
            + turn("廖議員裕德", QUESTION)
            + turn(answer_label, ANSWER))

    def test_unproven_deputy_yields_nothing(self):
        self.assertEqual(record_qa_records(MEETING, self.page()), [])

    def test_attendance_proves_deputy_qa(self):
        records = record_qa_records(
            MEETING, self.page(), "列 席：警察局副局長江振茂")
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["authority"], "警察局江副局長振茂")
        self.assertEqual(record["proposer"], "廖裕德")
        self.assertEqual(record["outcome"], ANSWER)

    def test_fire_deputy_proves_nothing(self):
        records = record_qa_records(
            MEETING, self.page(), "列 席：消防局副局長江振茂")
        self.assertEqual(records, [])

    def test_row_date_wins_over_quoted_date(self):
        page = transcript_page(
            "<tr><td>出席</td><td>警察局局長黃宗仁</td></tr>"
            + turn("廖議員裕德", "民國103年12月10日的取締件數為何？")
            + turn("黃局長宗仁", ANSWER))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["event_date"], "2025-05-07")

    def test_undated_row_falls_back_to_transcript_date(self):
        page = transcript_page(
            "<tr><td>出席</td><td>警察局局長黃宗仁</td></tr>"
            + turn("廖議員裕德", "民國103年12月10日的取締件數為何？")
            + turn("黃局長宗仁", ANSWER))
        meeting = dict(MEETING, event_date=None)
        records = record_qa_records(meeting, page)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["event_date"], "2014-12-10")


class NtpRecordDeputyAdapterTests(unittest.TestCase):
    def index_page(self, books):
        links = "".join(
            '<a href="/Home/BookAgenda?cBookMdslID=' + book_id
            + '"><p class="list-group-item-text">' + label + "</p></a>"
            for book_id, label in books)
        return ('<html><body><div id="div_BookMdsl"><div class="list-group">'
                + links + "</div></div></body></html>")

    def agenda_url(self, book_id):
        return ("https://ntpbook.ntp.gov.tw/Home/BookAgenda?cBookMdslID="
                + book_id)

    def adapter(self, pages=None, failing=None):
        source = record_source(copy.deepcopy(NWT))
        adapter = NtpRecordAdapter(source, session=Mock(headers={}))
        failing = failing or set()

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if url in failing:
                raise requests.ConnectionError("refused")
            if output_file is not None:
                output_file.write(b"%PDF-1.4 fake")
                return Mock()
            return Mock(content=pages[url].encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    def page_urls(self, mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def quoted_pages(self, row_date="114-05-07", name="業務質詢",
                     answer_label="黃局長宗仁"):
        return {
            INDEX_URL: self.index_page([(BOOK, "第4屆第5次定期會")]),
            self.agenda_url(BOOK): (
                "<html><body><table>"
                + row(row_date, name, G1, PDF1)
                + "</table></body></html>"),
            REC1: transcript_page(
                turn("廖議員裕德", "民國103年12月10日的取締件數為何？")
                + turn(answer_label, ANSWER)),
        }

    def test_row_date_keeps_matching_pdf(self):
        pages = self.quoted_pages()
        source, adapter, _ = self.adapter(pages=pages)
        with patch("national.adapters.ntp_record.pdf_pages",
                   return_value=["時 間：中華民國114年5月7日",
                                 "列 席：警察局局長黃宗仁"]):
            records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["event_date"], "2025-05-07")
        self.assertFalse(any("date mismatch" in warning
                             for warning in adapter.warnings))

    def test_different_day_pdf_still_dropped(self):
        pages = self.quoted_pages()
        source, adapter, _ = self.adapter(pages=pages)
        with patch("national.adapters.ntp_record.pdf_pages",
                   return_value=["時 間：中華民國114年5月8日",
                                 "列 席：警察局局長黃宗仁"]):
            records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertTrue(any(
            "NTP attendance PDF date mismatch: " + PDF1 in warning
            for warning in adapter.warnings))

    def test_deputy_needs_pdf_once(self):
        pages = {
            INDEX_URL: self.index_page([(BOOK, "第4屆第8次定期會")]),
            self.agenda_url(BOOK): (
                "<html><body><table>"
                + row("115-09-16", "市政總質詢", G1, PDF1)
                + "</table></body></html>"),
            REC1: transcript_page(
                turn("廖議員裕德", QUESTION)
                + turn("江副局長振茂", ANSWER)),
        }
        source, adapter, mock_response = self.adapter(pages=pages)
        with patch("national.adapters.ntp_record.pdf_pages",
                   return_value=["時 間：中華民國115年9月16日",
                                 "列 席：警察局副局長江振茂"]):
            records, _ = adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertEqual([url for url in opened if url.endswith(".pdf")],
                         [PDF1])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["authority"], "警察局江副局長振茂")

    def test_confirmed_chief_needs_no_pdf(self):
        pages = {
            INDEX_URL: self.index_page([(BOOK, "第4屆第8次定期會")]),
            self.agenda_url(BOOK): (
                "<html><body><table>"
                + row("115-09-16", "市政總質詢", G1, PDF1)
                + "</table></body></html>"),
            REC1: transcript_page(
                turn("廖議員裕德", QUESTION)
                + turn("方局長仰寧", ANSWER)),
        }
        source, adapter, mock_response = self.adapter(pages=pages)
        records, _ = adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertEqual([url for url in opened if url.endswith(".pdf")], [])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["authority"], "警察局方局長仰寧")


if __name__ == "__main__":
    unittest.main()
