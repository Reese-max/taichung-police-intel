import copy
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch
from urllib.parse import quote

import requests

from national.adapters.tpe_oral import (GENERAL_LIST_URL,
                                        GENERAL_OLDER_LIST_URL, LIST_URL,
                                        OLDER_LIST_URL, TpeOralAdapter,
                                        oral_source)
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
TPE = SOURCES["N-COUNCIL-TPE"]

SN_P15 = "15A5D276654A0E7C45332E7EE360E8A0"
SN_G15 = "15B5D276654A0E7C45332E7EE360E8A1"
SN_P14 = "14A5D276654A0E7C45332E7EE360E8A2"
SN_G14 = "14B5D276654A0E7C45332E7EE360E8A3"
SN_FILL = "14C5D276654A0E7C45332E7EE360E8A4"
SN_OLD = "13A5D276654A0E7C45332E7EE360E8A5"
SN_B0 = "12A5D276654A0E7C45332E7EE360E8B0"
SN_B1 = "13B5D276654A0E7C45332E7EE360E8B1"
SN_B2 = "13C5D276654A0E7C45332E7EE360E8B2"
SN_B3 = "14D5D276654A0E7C45332E7EE360E8B3"
SN_R1 = "13D5D276654A0E7C45332E7EE360E8C1"
SN_R2 = "13E5D276654A0E7C45332E7EE360E8C2"
SN_R3 = "13F5D276654A0E7C45332E7EE360E8C3"
SN_DUP = "14E5D276654A0E7C45332E7EE360E8C4"

QUESTION = "請問警察局行人穿越道的取締標準為何，如何認定要開單？"
ANSWER = "向議員報告，各類行人穿越道都依規定執法取締，標準一致。"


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


def police_transcript(date_line="質詢日期：中華民國 115年 8月 14日 \n"):
    return ("警政衛生部門質詢第 13組 \n" + date_line
            + "主席(張議員志豪)： \n  大家午安，現在繼續進行質詢。 \n"
            + "許議員淑華： \n  " + QUESTION + " \n"
            + "警察局林局長炎田： \n  " + ANSWER + " \n")


def general_transcript(date_line="質詢日期：中華民國 115年 9月 11日 \n"):
    return ("市政總質詢第 1組 \n" + date_line
            + "質詢對象：蔣市長萬安 \n質詢議員：徐立信 \n"
            + "主席（戴議長錫欽）： \n  繼續進行市政總質詢。 \n"
            + "徐議員立信： \n  " + QUESTION + " \n"
            + "警察局林局長炎田： \n  " + ANSWER + " \n")


class TpeOralAllTermsTests(unittest.TestCase):
    def adapter(self, pages, today=None, failing=None, stored=None,
                general=True, older_terms=False):
        source = oral_source(copy.deepcopy(TPE))
        adapter = TpeOralAdapter(
            source, session=Mock(headers={}), today=today,
            stored_outcomes=stored, general=general,
            older_terms=older_terms)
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
        transcripts.get(sn) or the default police transcript. List
        urls absent from the map answer empty first pages."""
        list_rows = list_rows or {}
        pages = {}
        pdf_urls = {}
        for rows_by_page in list_rows.values():
            for rows in rows_by_page:
                for session, category, name, date_text, sn in rows:
                    pdf_name = sn[:4] + "-1"
                    pages[detail_url(sn)] = detail_page([pdf_name])
                    text = (transcripts or {}).get(
                        sn, police_transcript())
                    pages[pdf_url(pdf_name)] = text
                    pdf_urls[sn] = pdf_url(pdf_name)
        for list_url in (LIST_URL, OLDER_LIST_URL, GENERAL_LIST_URL,
                         GENERAL_OLDER_LIST_URL):
            by_page = list_rows.get(list_url, [[]])
            for number, rows in enumerate(by_page, start=1):
                pages[list_url + "&page=" + str(number)
                      + "&PageSize=100"] = list_page(rows)
        return pages, pdf_urls

    def test_13th_term_general_meeting_read(self):
        """A 市政總質詢 row dated 111/11/07 that appears only on the
        all-terms 大會 list is read and reported in the new warning."""
        row = ("第13屆第08次定期大會", "大會", "市政總質詢第09組",
               "111/11/07", SN_OLD)
        pages, pdf_urls = self.build_pages(
            {GENERAL_OLDER_LIST_URL: [[row], []]},
            transcripts={SN_OLD: general_transcript(
                "質詢日期：中華民國 111年 11月 7日 \n")})
        source, adapter, _ = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True)
        records, _ = adapter.fetch(source, None)
        found = [record for record in records
                 if record["official_url"] == pdf_urls[SN_OLD]]
        self.assertEqual(len(found), 1)
        record = found[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["event_date"], "2022-11-07")
        self.assertEqual(record["case_number"],
                         "第13屆第08次定期大會 市政總質詢")
        self.assertIn(
            "TPE oral general older term: window 0 of 1; "
            "police Q&A: 1", adapter.warnings)

    def _term15_pages(self, with_15th_rows=True, transcripts=None):
        """A site whose default lists hold only a 15th-term row dated
        116/03/10 (or nothing): the 14th-term 警政衛生 row 115/08/14
        sits on the all-terms list behind an all->=START_DATE page,
        and the 14th-term 市政總質詢 row 115/09/11 only on the
        all-terms 大會 list."""
        police_default = ([[("第15屆第01次定期大會", "警政衛生",
                             "警政衛生部門質詢第01組", "116/03/10",
                             SN_P15)], []]
                          if with_15th_rows else [[]])
        general_default = ([[("第15屆第01次定期大會", "大會",
                              "市政總質詢第1組", "116/03/10",
                              SN_G15)], []]
                           if with_15th_rows else [[]])
        texts = {SN_G15: general_transcript(),
                 SN_G14: general_transcript()}
        texts.update(transcripts or {})
        return self.build_pages(
            {LIST_URL: police_default,
             OLDER_LIST_URL: [
                 [("第14屆第01次定期大會", "警政衛生",
                   "警政衛生委員會考察", "112/04/18", SN_FILL)],
                 [("第14屆第08次定期大會", "警政衛生",
                   "警政衛生部門質詢第13組", "115/08/14", SN_P14)],
                 []],
             GENERAL_LIST_URL: general_default,
             GENERAL_OLDER_LIST_URL: [
                 [("第14屆第08次定期大會", "大會",
                   "市政總質詢第13組", "115/09/11", SN_G14)],
                 []]},
            transcripts=texts)

    def test_14th_term_rows_recovered_after_default_moves_to_15th(self):
        """The all-terms walks keep reading 14th-term rows once the
        default lists hold the 15th term; the all->=START_DATE page in
        front of the wanted 警政衛生 row does not stop the walk."""
        pages, pdf_urls = self._term15_pages()
        source, adapter, mock_response = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True)
        records, _ = adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertIn(pdf_urls[SN_P14], opened)
        self.assertIn(pdf_urls[SN_G14], opened)
        by_url = {record["official_url"]: record
                  for record in records}
        self.assertEqual(by_url[pdf_urls[SN_P14]]["event_date"],
                         "2026-08-14")
        self.assertEqual(by_url[pdf_urls[SN_G14]]["event_date"],
                         "2026-09-11")
        self.assertEqual(by_url[pdf_urls[SN_G14]]["case_number"],
                         "第14屆第08次定期大會 市政總質詢")

    def test_14th_term_rows_recovered_with_empty_default_lists(self):
        pages, pdf_urls = self._term15_pages(with_15th_rows=False)
        source, adapter, mock_response = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True)
        records, _ = adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertIn(pdf_urls[SN_P14], opened)
        self.assertIn(pdf_urls[SN_G14], opened)
        by_url = {record["official_url"]: record
                  for record in records}
        self.assertIn(pdf_urls[SN_P14], by_url)
        self.assertIn(pdf_urls[SN_G14], by_url)

    def test_legacy_sn_pages_do_not_stop_all_terms_walks(self):
        """As on the site, the _qry lists open with pages of rows whose
        FileGrpKindSN is 16-hex, which list_meetings parses to zero
        rows; the walks must keep going to the supported rows behind
        them."""
        pages, pdf_urls = self.build_pages(
            {OLDER_LIST_URL: [
                [("第12屆第05次定期大會", "警政衛生",
                  "警政衛生部門質詢第05組", "107/03/09",
                  "9A5D276654A0E7C4")],
                [("第13屆第08次定期大會", "警政衛生",
                  "警政衛生部門質詢第10組", "111/11/07", SN_P14)],
                []],
             GENERAL_OLDER_LIST_URL: [
                [("第12屆第05次定期大會", "大會",
                  "市政總質詢第5組", "107/03/12", "8B5D276654A0E7C5")],
                [("第13屆第08次定期大會", "大會",
                  "市政總質詢第9組", "111/11/09", SN_G14)],
                []]},
            transcripts={SN_G14: general_transcript(
                "質詢日期：中華民國 111年 11月 9日 \n")})
        source, adapter, mock_response = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True)
        records, _ = adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertIn(pdf_urls[SN_P14], opened)
        self.assertIn(pdf_urls[SN_G14], opened)
        by_url = {record["official_url"]: record
                  for record in records}
        self.assertIn(pdf_urls[SN_P14], by_url)
        self.assertEqual(by_url[pdf_urls[SN_G14]]["event_date"],
                         "2022-11-09")

    def test_general_boundary_dates(self):
        """107/12/24 is never opened; 107/12/25, 111/12/24 and
        111/12/25 are."""
        pages, pdf_urls = self.build_pages(
            {GENERAL_LIST_URL: [
                [("第14屆第01次定期大會", "大會", "市政總質詢第1組",
                  "111/12/25", SN_B3)],
                []],
             GENERAL_OLDER_LIST_URL: [
                 [("第12屆第08次定期大會", "大會", "市政總質詢第9組",
                   "107/12/24", SN_B0),
                  ("第13屆第01次定期大會", "大會", "市政總質詢第1組",
                   "107/12/25", SN_B1),
                  ("第13屆第08次定期大會", "大會", "市政總質詢第9組",
                   "111/12/24", SN_B2)],
                 []]},
            transcripts={sn: general_transcript()
                         for sn in (SN_B0, SN_B1, SN_B2, SN_B3)})
        source, adapter, mock_response = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True)
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertNotIn(detail_url(SN_B0), opened)
        self.assertNotIn(pdf_urls[SN_B0], opened)
        self.assertIn(pdf_urls[SN_B1], opened)
        self.assertIn(pdf_urls[SN_B2], opened)
        self.assertIn(pdf_urls[SN_B3], opened)

    def test_general_older_rotation_covers_term_over_days(self):
        rows = [("第13屆第08次定期大會", "大會", "市政總質詢第09組",
                 "111/11/07", SN_R1),
                ("第13屆第08次定期大會", "大會", "市政總質詢第10組",
                 "111/11/08", SN_R2),
                ("第13屆第08次定期大會", "大會", "市政總質詢第11組",
                 "111/11/09", SN_R3)]
        pages, pdf_urls = self.build_pages(
            {GENERAL_OLDER_LIST_URL: [rows, []]},
            transcripts={sn: general_transcript()
                         for sn in (SN_R1, SN_R2, SN_R3)})
        read_all = []
        for ordinal in (738000, 738001, 738002):
            source, adapter, mock_response = self.adapter(
                pages, today=date.fromordinal(ordinal),
                older_terms=True)
            with patch.object(TpeOralAdapter, "GENERAL_OLDER_PER_RUN",
                              1):
                adapter.fetch(source, None)
            read_all.append(
                [url for url in self.page_urls(mock_response)
                 if "DownloadFile" in url])
        for day in read_all:
            self.assertEqual(len(day), 1)
        self.assertEqual({day[0] for day in read_all},
                         {pdf_urls[sn] for sn in (SN_R1, SN_R2, SN_R3)})

    def test_general_older_list_page1_failure_warns_and_keeps_records(
            self):
        police_row = ("第14屆第08次定期大會", "警政衛生",
                      "警政衛生部門質詢第13組", "115/08/14", SN_P14)
        general_row = ("第14屆第08次定期大會", "大會",
                       "市政總質詢第1組", "115/10/15", SN_G14)
        pages, pdf_urls = self.build_pages(
            {LIST_URL: [[police_row], []],
             GENERAL_LIST_URL: [[general_row], []],
             GENERAL_OLDER_LIST_URL: [[], []]},
            transcripts={SN_G14: general_transcript()})
        source, adapter, _ = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True,
            failing={GENERAL_OLDER_LIST_URL + "&page=1&PageSize=100"})
        records, _ = adapter.fetch(source, None)
        self.assertTrue(any(warning.startswith(
            "TPE oral general older list page 1")
            for warning in adapter.warnings))
        by_url = {record["official_url"]: record
                  for record in records}
        self.assertIn(pdf_urls[SN_P14], by_url)
        self.assertIn(pdf_urls[SN_G14], by_url)

    def test_no_qry_without_older_terms_or_today(self):
        police_row = ("第14屆第08次定期大會", "警政衛生",
                      "警政衛生部門質詢第13組", "115/08/14", SN_P14)
        general_row = ("第14屆第08次定期大會", "大會",
                       "市政總質詢第1組", "115/10/15", SN_G14)
        pages, _ = self.build_pages(
            {LIST_URL: [[police_row], []],
             GENERAL_LIST_URL: [[general_row], []]},
            transcripts={SN_G14: general_transcript()})

        source, adapter, mock_response = self.adapter(
            pages, today=date.fromordinal(738000))
        adapter.fetch(source, None)
        self.assertFalse(any("_qry=" in url
                             for url in self.page_urls(mock_response)))

        source, adapter, mock_response = self.adapter(
            pages, older_terms=True)
        adapter.fetch(source, None)
        self.assertFalse(any("_qry=" in url
                             for url in self.page_urls(mock_response)))

        source, adapter, mock_response = self.adapter(
            pages, today=date.fromordinal(738000), general=False,
            older_terms=True)
        adapter.fetch(source, None)
        self.assertFalse(any(url.startswith(GENERAL_LIST_URL)
                             for url in self.page_urls(mock_response)))

    def test_row_on_both_general_lists_opened_once(self):
        row = ("第14屆第08次定期大會", "大會", "市政總質詢第1組",
               "115/10/15", SN_DUP)
        pages, pdf_urls = self.build_pages(
            {GENERAL_LIST_URL: [[row], []],
             GENERAL_OLDER_LIST_URL: [[row], []]},
            transcripts={SN_DUP: general_transcript()})
        source, adapter, mock_response = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True)
        adapter.fetch(source, None)
        self.assertEqual(
            self.page_urls(mock_response).count(detail_url(SN_DUP)), 1)
        self.assertIn(pdf_urls[SN_DUP],
                      self.page_urls(mock_response))


if __name__ == "__main__":
    unittest.main()
