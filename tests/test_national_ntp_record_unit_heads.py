"""Police unit-head replies (分局長/大隊長/...) are stored as police answers
for New Taipei: 分局長 labels always count, 大隊長/隊長/督察長/科長 labels
count only when a police-prefix string proves them, and every other new
title keeps its turn but never pairs with a councilor's question."""
import copy
import json
import unittest
from unittest.mock import Mock, patch

import requests

from national.ntp_record import (
    police_unit_head_labels,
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
PDF1 = ("https://ntpbook.ntp.gov.tw/Mam/BookAgendaAnnex/202609/"
        "fce66f88-0f90-435b-8977-12318eb2b9e2.pdf")

QUESTION = "請問警察局行人穿越道的取締標準為何，如何認定要開單？"
ANSWER = "行人穿越道，是，各類的行人穿越道都依規定執法取締。"
QUESTION2 = "那警察局監視器的布建進度到哪裡了？"
ANSWER2 = "今年已完成八成的建置目標，明年會全部完成。"


def row(date, name, agenda_id, pdf=None):
    pdf_cell = ("<td><p><a href=\"" + pdf + "\">摘要紀錄</a></p></td>"
                if pdf else "<td></td>")
    return ("<tr><td>" + date + "</td><td>三</td><td></td><td>" + name
            + "</td><td></td>" + pdf_cell
            + "<td><a href=\"/Home/BookAgenda/ViewRecord?cBookAgendaID="
            + agenda_id + "\">會議紀錄</a></td><td></td></tr>")


def transcript_page(body):
    return ('<html><body><h6>第4屆第8次定期會會議紀錄</h6>'
            '<table id="table_AVRec">' + body + '</table></body></html>')


def raw_turn(label_cell, text):
    return ('<tr><td style="white-space: nowrap;" valign="top">' + label_cell
            + '</td><td data-voxel-avrecb="ParaDesc">' + text + '</td></tr>')


def turn(label, text):
    return raw_turn(label + "：", text)


MEETING = {"agenda_id": G1, "session_label": "第4屆第8次定期會",
           "title": "115-09-16三市政總質詢市政總質詢摘要紀錄會議紀錄影音紀錄",
           "event_date": "2026-09-16", "url": REC1}


class NtpRecordUnitHeadQaTests(unittest.TestCase):
    def page(self, answer_label, colon="："):
        return transcript_page(
            turn("廖議員裕德", QUESTION)
            + raw_turn(answer_label + colon, ANSWER))

    def assert_one_record(self, records, authority):
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["authority"], authority)
        self.assertEqual(record["outcome"], ANSWER)
        self.assertEqual(record["title"], "廖裕德議員問警察局：" + QUESTION)
        self.assertNotIn(ANSWER, record["title"])

    def test_branch_chief_reply(self):
        records = record_qa_records(MEETING, self.page("江分局長振茂"))
        self.assert_one_record(records, "警察局江分局長振茂")

    def test_deputy_branch_chief_reply(self):
        records = record_qa_records(MEETING, self.page("陳副分局長大明"))
        self.assert_one_record(records, "警察局陳副分局長大明")

    def test_compound_surname_branch_chief(self):
        records = record_qa_records(MEETING, self.page("張簡分局長大明"))
        self.assert_one_record(records, "警察局張簡分局長大明")

    def test_hsieh_surname_branch_chief(self):
        records = record_qa_records(MEETING, self.page("謝分局長大明"))
        self.assert_one_record(records, "警察局謝分局長大明")

    def test_half_width_colon_label(self):
        records = record_qa_records(
            MEETING, self.page("江分局長振茂", colon=":"))
        self.assert_one_record(records, "警察局江分局長振茂")

    def test_squad_leader_needs_police_proof(self):
        page = self.page("王大隊長大明")
        self.assertEqual(record_qa_records(MEETING, page), [])
        self.assertEqual(record_qa_records(
            MEETING, page, "列 席：消防局第一大隊大隊長王大明"), [])
        self.assertEqual(record_qa_records(
            MEETING, page,
            "列 席：警察局局長方仰寧消防局第一大隊大隊長王大明"), [])
        records = record_qa_records(
            MEETING, page, "列 席：警察局交通警察大隊大隊長王大明")
        self.assert_one_record(records, "警察局王大隊長大明")
        records = record_qa_records(
            MEETING, page, "列 席：警察局 交通警察大隊\n大隊長王大明")
        self.assert_one_record(records, "警察局王大隊長大明")
        records = record_qa_records(
            MEETING, page, "列 席：警察局交通警察大隊王大隊長大明")
        self.assert_one_record(records, "警察局王大隊長大明")

    def test_other_official_reply_not_glued(self):
        page = transcript_page(
            turn("廖議員裕德", QUESTION)
            + turn("王總經理大明", "自來水公司的供水業務都依計畫執行，請議員放心。")
            + turn("方局長仰寧", ANSWER))
        records = record_qa_records(
            MEETING, page, "列 席：警察局局長方仰寧")
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["title"],
                         "廖裕德議員問警察局：" + QUESTION)
        self.assertEqual(records[0]["authority"], "警察局方局長仰寧")

    def test_prose_unit_title_not_a_label(self):
        page = transcript_page(
            "<tr><td>出席</td><td>警察局局長方仰寧</td></tr>"
            + turn("廖議員裕德",
                   "派出所警力不足。請分局長說明：何時補足警力？")
            + turn("方局長仰寧",
                   "警力部分我們會儘速補足派出所所需人力。"))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["authority"], "警察局方局長仰寧")
        self.assertIn("請分局長說明：何時補足警力？", records[0]["title"])

    def test_labels_validation(self):
        for bad in (None, 5):
            with self.assertRaises(ValueError):
                police_unit_head_labels(bad)
            with self.assertRaises(ValueError):
                police_unit_head_labels("江分局長振茂：是。", bad)
        self.assertEqual(police_unit_head_labels(""), set())


class NtpRecordUnitHeadAdapterTests(unittest.TestCase):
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

    def test_unit_head_and_chief_open_pdf_once(self):
        pages = {
            INDEX_URL: self.index_page([(BOOK, "第4屆第8次定期會")]),
            self.agenda_url(BOOK): (
                "<html><body><table>"
                + row("115-09-16", "市政總質詢", G1, PDF1)
                + "</table></body></html>"),
            REC1: transcript_page(
                turn("廖議員裕德", QUESTION)
                + turn("江分局長振茂", ANSWER)
                + turn("林議員國春", QUESTION2)
                + turn("黃局長宗仁", ANSWER2)),
        }
        source, adapter, mock_response = self.adapter(pages=pages)
        with patch("national.adapters.ntp_record.pdf_pages",
                   return_value=["時 間：中華民國115年9月16日",
                                 "列 席：警察局局長黃宗仁"]):
            records, _ = adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertEqual([url for url in opened if url.endswith(".pdf")],
                         [PDF1])
        self.assertEqual(len(records), 2)
        self.assertEqual(
            {record["authority"] for record in records},
            {"警察局江分局長振茂", "警察局黃局長宗仁"})


if __name__ == "__main__":
    unittest.main()
