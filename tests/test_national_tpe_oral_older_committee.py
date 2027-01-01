import copy
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch
from urllib.parse import quote

import requests

from national.adapters.tpe_oral import (LIST_URL, OLDER_LIST_URL,
                                        TpeOralAdapter, oral_source)
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
TPE = SOURCES["N-COUNCIL-TPE"]

TODAY = date.fromordinal(738000)

SN_A = "AA12D276654A0E7C45332E7EE360E8A1"
SN_B = "BB22D276654A0E7C45332E7EE360E8B2"
SN_C = "CC32D276654A0E7C45332E7EE360E8C3"
SN_D = "DD42D276654A0E7C45332E7EE360E8D4"

QUESTION = "請問警察局行人穿越道的取締標準為何，如何認定要開單？"
ANSWER = "向議員報告，各類行人穿越道都依規定執法取締，標準一致。"

OPTIONS = {"committee": True, "older_terms": True, "twelfth_term": True}


def list_page(rows):
    body = ""
    for session, category, name, date_text, sn in rows:
        body += ("<tr><td><span>" + session + "</span></td>"
                 "<td><span>" + category + "</span></td>"
                 "<td><span><a href=\"MeetingMinutesDetail.aspx"
                 "?n=13535&GrpKind=3&FileGrpKindSN=" + sn + "\">"
                 + name + "</a></span></td>"
                 "<td><span>" + date_text + "</span></td></tr>")
    return "<html><body><table>" + body + "</table></body></html>"


def detail_url(sn):
    return ("https://www.tcc.gov.tw/MeetingMinutesDetail.aspx"
            "?n=13535&GrpKind=3&FileGrpKindSN=" + sn)


def pdf_url(name):
    return ("https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx"
            "?FileName=" + quote(name + ".pdf")
            + "&FilePath=pdf/&FileGrpKind=3")


def detail_page(names):
    items = ""
    for name in names:
        items += ('<li class="pdf"><a href="https://obasfront.tcc.gov.tw'
                  '/Agenda/DownloadFile.aspx?FileName='
                  + quote(name + ".pdf")
                  + '&FilePath=pdf/&FileGrpKind=3">pdf</a></li>')
    return "<html><body><ul>" + items + "</ul></body></html>"


def committee_transcript(answerer="警察局陳局長嘉昌"):
    """A committee-meeting transcript: no 質詢日期 line, so the list-row
    date is the record's event_date."""
    return ("警政衛生部門工作報告 \n"
            "主席(張議員志豪)： \n  大家午安，現在進行部門工作報告。 \n"
            "許議員淑華： \n  " + QUESTION + " \n"
            + answerer + "： \n  " + ANSWER + " \n")


def police_transcript():
    return ("警政衛生部門質詢第 1組 \n"
            "質詢日期：中華民國 108年 5月 10日 \n"
            "主席(張議員志豪)： \n  大家午安，現在繼續進行質詢。 \n"
            "許議員淑華： \n  " + QUESTION + " \n"
            "警察局陳局長嘉昌： \n  " + ANSWER + " \n")


def row(sn, date_text, name, session="第13屆第01次定期大會"):
    return (session, "警政衛生", name, date_text, sn)


class TpeOralOlderCommitteeTests(unittest.TestCase):
    def adapter(self, pages, today=TODAY, failing=None, stored=None,
                **options):
        source = oral_source(copy.deepcopy(TPE))
        adapter = TpeOralAdapter(
            source, session=Mock(headers={}), today=today,
            stored_outcomes=stored, **options)
        failing = failing or set()

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if url in failing:
                raise requests.ConnectionError("refused")
            body = pages[url]
            if output_file is not None:
                output_file.write(body.encode("utf-8"))
                return Mock()
            return Mock(content=body.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        pdf_patcher = patch(
            "national.adapters.tpe_oral.pdf_pages",
            side_effect=lambda handle: [handle.read().decode("utf-8")])
        pdf_patcher.start()
        self.addCleanup(pdf_patcher.stop)
        return source, adapter, mock_response

    def page_urls(self, mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def build_pages(self, list_rows=None, transcripts=None):
        """list_rows: {list_url: [page1_rows, page2_rows, ...]}; each
        row is (session, category, name, roc_date, sn) and gets one
        detail page serving one PDF named <sn[:4]>-1 whose body is
        transcripts.get(sn) or the default committee transcript."""
        list_rows = list_rows or {}
        pages = {}
        pdf_urls = {}
        for rows_by_page in list_rows.values():
            for rows in rows_by_page:
                for session, category, name, date_text, sn in rows:
                    pdf_name = sn[:4] + "-1"
                    pages[detail_url(sn)] = detail_page([pdf_name])
                    text = (transcripts or {}).get(
                        sn, committee_transcript())
                    pages[pdf_url(pdf_name)] = text
                    pdf_urls[sn] = pdf_url(pdf_name)
        for list_url in (LIST_URL, OLDER_LIST_URL):
            by_page = list_rows.get(list_url, [[]])
            for number, rows in enumerate(by_page, start=1):
                pages[list_url + "&page=" + str(number)
                      + "&PageSize=100"] = list_page(rows)
        return pages, pdf_urls

    def test_thirteenth_committee_meeting_read(self):
        """A 警政衛生部門工作報告1080429 row dated 108/04/29 yields one
        council_qa record under the 警政衛生委員會 label with the
        list-row date."""
        item = row(SN_A, "108/04/29", "警政衛生部門工作報告1080429")
        pages, pdf_urls = self.build_pages({OLDER_LIST_URL: [[item], []]})
        source, adapter, _ = self.adapter(pages, **OPTIONS)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["event_date"], "2019-04-29")
        self.assertEqual(record["case_number"],
                         "第13屆第01次定期大會 警政衛生委員會")
        self.assertEqual(record["proposer"], "許淑華")
        self.assertTrue(record["authority"].startswith("警察局"))
        self.assertEqual(record["official_url"], pdf_urls[SN_A])
        self.assertLessEqual(len(record["outcome"]), 120)
        self.assertIn("TPE oral older committee: window 0 of 1; "
                      "police Q&A: 1", adapter.warnings)

    def test_twelfth_prefixless_inquiry_opened_and_labeled(self):
        """A 12th-term 專案小組調查1050506-1 row carries no 警政衛生 in
        its name: it is opened and stored under the 警政衛生委員會
        label."""
        item = row(SN_A, "105/05/06", "專案小組調查1050506-1",
                   session="第12屆第06次定期大會")
        pages, pdf_urls = self.build_pages({OLDER_LIST_URL: [[item], []]})
        source, adapter, mock_response = self.adapter(pages, **OPTIONS)
        records, _ = adapter.fetch(source, None)
        self.assertIn(pdf_urls[SN_A], self.page_urls(mock_response))
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["case_number"],
                         "第12屆第06次定期大會 警政衛生委員會")
        self.assertEqual(record["event_date"], "2016-05-06")
        self.assertEqual(record["official_url"], pdf_urls[SN_A])

    def test_date_limits(self):
        """A 103/12/24 row is never opened; 103/12/25 and 111/12/24
        rows are opened by the older-committee walk; a 111/12/25 row is
        opened once by the current committee walk and is not counted in
        the new warning."""
        items = [
            row(SN_A, "103/12/24", "警政衛生部門工作報告1031224",
                session="第11屆第08次定期大會"),
            row(SN_B, "103/12/25", "警政衛生部門工作報告1031225",
                session="第12屆第01次定期大會"),
            row(SN_C, "111/12/24", "警政衛生部門工作報告1111224",
                session="第13屆第08次定期大會"),
        ]
        current = row(SN_D, "111/12/25", "警政衛生部門工作報告1111225",
                      session="第14屆第01次定期大會")
        pages, pdf_urls = self.build_pages(
            {LIST_URL: [[current], []],
             OLDER_LIST_URL: [items, []]})
        source, adapter, mock_response = self.adapter(pages, **OPTIONS)
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertNotIn(detail_url(SN_A), opened)
        self.assertNotIn(pdf_urls[SN_A], opened)
        self.assertIn(pdf_urls[SN_B], opened)
        self.assertIn(pdf_urls[SN_C], opened)
        self.assertEqual(opened.count(detail_url(SN_D)), 1)
        self.assertIn("TPE oral older committee: window 0 of 1; "
                      "police Q&A: 2", adapter.warnings)

    def test_field_undated_and_qa_rows(self):
        """A 考察 row and a row without a date are never opened; a
        警政衛生部門質詢第01組 row dated 108/05/10 is opened exactly once
        and keeps the 警政衛生部門質詢 label."""
        items = [
            row(SN_A, "108/05/10", "警政衛生委員會考察1080510"),
            row(SN_B, "", "警政衛生分組審查"),
            row(SN_C, "108/05/10", "警政衛生部門質詢第01組"),
            row(SN_D, "108/04/29", "警政衛生部門工作報告1080429"),
        ]
        pages, pdf_urls = self.build_pages(
            {OLDER_LIST_URL: [items, []]},
            transcripts={SN_C: police_transcript()})
        source, adapter, mock_response = self.adapter(pages, **OPTIONS)
        records, _ = adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        for sn in (SN_A, SN_B):
            self.assertNotIn(detail_url(sn), opened)
            self.assertNotIn(pdf_urls[sn], opened)
        self.assertEqual(opened.count(detail_url(SN_C)), 1)
        qa = [record for record in records
              if record["official_url"] == pdf_urls[SN_C]]
        self.assertEqual(len(qa), 1)
        self.assertEqual(qa[0]["case_number"],
                         "第13屆第01次定期大會 警政衛生部門質詢")
        self.assertEqual(qa[0]["event_date"], "2019-05-10")
        self.assertIn(pdf_urls[SN_D], opened)
        self.assertIn("TPE oral older committee: window 0 of 1; "
                      "police Q&A: 1", adapter.warnings)

    def test_rotation_reaches_every_meeting(self):
        """OLDER_COMMITTEE_PER_RUN=1 with three older committee
        meetings: three consecutive days together open all three, one
        per day."""
        items = [
            row(SN_A, "109/04/15", "警政衛生部門工作報告1090415",
                session="第13屆第03次定期大會"),
            row(SN_B, "110/04/27", "警政衛生部門工作報告1100427",
                session="第13屆第05次定期大會"),
            row(SN_C, "110/11/18", "警政衛生分組審查1101118",
                session="第13屆第06次定期大會"),
        ]
        pages, pdf_urls = self.build_pages({OLDER_LIST_URL: [items, []]})
        read_all = []
        for ordinal in (738000, 738001, 738002):
            source, adapter, mock_response = self.adapter(
                pages, today=date.fromordinal(ordinal), **OPTIONS)
            with patch.object(TpeOralAdapter, "OLDER_COMMITTEE_PER_RUN",
                              1):
                adapter.fetch(source, None)
            read_all.append([url for url in self.page_urls(mock_response)
                             if "DownloadFile" in url])
        for day in read_all:
            self.assertEqual(len(set(day)), 1)
        self.assertEqual(
            {url for day in read_all for url in day},
            {pdf_urls[sn] for sn in (SN_A, SN_B, SN_C)})

    def test_each_gate_off_reads_nothing(self):
        """With any one of committee, older_terms, twelfth_term or
        today left out, the older committee meeting is not opened and
        no TPE oral older committee warning appears."""
        item = row(SN_A, "110/04/27", "警政衛生部門工作報告1100427",
                   session="第13屆第05次定期大會")
        pages, pdf_urls = self.build_pages({OLDER_LIST_URL: [[item], []]})
        variants = [dict(OPTIONS, **{"committee": False}),
                    dict(OPTIONS, **{"older_terms": False}),
                    dict(OPTIONS, **{"twelfth_term": False})]
        for options in variants:
            source, adapter, mock_response = self.adapter(
                pages, **options)
            adapter.fetch(source, None)
            self.assertNotIn(pdf_urls[SN_A],
                             self.page_urls(mock_response))
            self.assertNotIn(detail_url(SN_A),
                             self.page_urls(mock_response))
            self.assertFalse(any(
                warning.startswith("TPE oral older committee")
                for warning in adapter.warnings))
        source, adapter, mock_response = self.adapter(
            pages, today=None, **OPTIONS)
        adapter.fetch(source, None)
        self.assertNotIn(pdf_urls[SN_A], self.page_urls(mock_response))
        self.assertFalse(any(
            warning.startswith("TPE oral older committee")
            for warning in adapter.warnings))

    def test_no_police_speaker_yields_no_record(self):
        """A committee transcript answered only by 衛生局黃局長建華
        produces no record."""
        item = row(SN_A, "110/04/27", "警政衛生部門工作報告1100427",
                   session="第13屆第05次定期大會")
        pages, _ = self.build_pages(
            {OLDER_LIST_URL: [[item], []]},
            transcripts={SN_A: committee_transcript("衛生局黃局長建華")})
        source, adapter, _ = self.adapter(pages, **OPTIONS)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertIn("TPE oral older committee: window 0 of 1; "
                      "police Q&A: 0", adapter.warnings)

    def test_failed_part_keeps_rows_and_stale_id_retracted(self):
        """When one of two older committee PDFs fails to download, the
        other meeting's record is still returned and nothing is added
        to retracted_ids for the failed one; a stored id of a
        successfully read PDF that the parse no longer produces is
        retracted."""
        items = [
            row(SN_A, "109/10/27", "警政衛生部門工作報告1091027",
                session="第13屆第04次定期大會"),
            row(SN_B, "110/04/27", "警政衛生部門工作報告1100427",
                session="第13屆第05次定期大會"),
        ]
        pages, pdf_urls = self.build_pages({OLDER_LIST_URL: [items, []]})
        source, adapter, _ = self.adapter(
            pages, failing={pdf_urls[SN_B]}, **OPTIONS)
        records, _ = adapter.fetch(source, None)
        self.assertEqual([record["official_url"] for record in records],
                         [pdf_urls[SN_A]])
        self.assertEqual(adapter.retracted_ids, [])

        stale_id = "tpe-oral:" + SN_A[:4] + "-1:99"
        stored = [(stale_id, "舊答復"), ("tpe-oral:other:1", "x")]
        source, adapter, _ = self.adapter(
            pages, stored=stored, **OPTIONS)
        adapter.fetch(source, None)
        self.assertIn(stale_id, adapter.retracted_ids)
        self.assertNotIn("tpe-oral:other:1", adapter.retracted_ids)

    def test_committee_requests_same_list_urls(self):
        """committee=True requests exactly the same MeetingMinutes.aspx
        list-page URLs as committee=False."""
        item = row(SN_A, "110/04/27", "警政衛生部門工作報告1100427",
                   session="第13屆第05次定期大會")
        pages, _ = self.build_pages({OLDER_LIST_URL: [[item], []]})
        requested = []
        for options in (dict(OPTIONS),
                        dict(OPTIONS, **{"committee": False})):
            source, adapter, mock_response = self.adapter(
                pages, **options)
            adapter.fetch(source, None)
            requested.append([url for url in self.page_urls(mock_response)
                              if "MeetingMinutes.aspx" in url])
        self.assertEqual(requested[0], requested[1])


if __name__ == "__main__":
    unittest.main()
