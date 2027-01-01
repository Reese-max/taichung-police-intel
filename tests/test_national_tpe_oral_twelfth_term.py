import contextlib
import copy
import importlib.util
import io
import json
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.parse import quote

import requests

from national.adapters.tpe_oral import (GENERAL_LIST_URL,
                                        GENERAL_OLDER_LIST_URL, LIST_URL,
                                        OLDER_LIST_URL, TpeOralAdapter,
                                        oral_source)
from national.store import ROOT
from national.tpe_oral import list_meetings

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
TPE = SOURCES["N-COUNCIL-TPE"]

SN_T1 = "9A5D276654A0E7C4"
SN_T2 = "8B5D276654A0E7C5"
SN_T3 = "7C5D276654A0E7C6"
SN_BEFORE = "4F5D276654A0E7C9"
SN_START = "3A5D276654A0E7CA"
SN_MID = "2B5D276654A0E7CB"
SN_END = "1C5D276654A0E7CC"
SN_CHECK = "5E5D276654A0E7C8"
SN_13P = "13A5D276654A0E7C45332E7EE360E8A5"
SN_14P = "14A5D276654A0E7C45332E7EE360E8A2"
SN_13G = "23B5D276654A0E7C45332E7EE360E8A6"
SN_14G = "24A5D276654A0E7C45332E7EE360E8A3"
SN_12G = "6D5D276654A0E7C7"
SN_MIN13 = "0A5D276654A0E7C45332E7EE360E8AA7"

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


def police_transcript(date_line="質詢日期：中華民國 105年 4月 20日 \n"):
    return ("警政衛生部門質詢第 3組 \n" + date_line
            + "主席(吳議員志剛)： \n  大家午安，現在繼續進行質詢。 \n"
            + "許議員淑華： \n  " + QUESTION + " \n"
            + "警察局邱局長豐光： \n  " + ANSWER + " \n")


def general_transcript(date_line="質詢日期：中華民國 106年 5月 10日 \n"):
    return ("市政總質詢第 1組 \n" + date_line
            + "質詢對象：柯市長文哲 \n質詢議員：李建昌 \n"
            + "主席（陳議員孋輝）： \n  繼續進行市政總質詢。 \n"
            + "李議員建昌： \n  " + QUESTION + " \n"
            + "警察局邱局長豐光： \n  " + ANSWER + " \n")


class TpeOralTwelfthTermTests(unittest.TestCase):
    def adapter(self, pages, today=None, failing=None, stored=None,
                general=True, older_terms=False, twelfth_term=False):
        source = oral_source(copy.deepcopy(TPE))
        adapter = TpeOralAdapter(
            source, session=Mock(headers={}), today=today,
            stored_outcomes=stored, general=general,
            older_terms=older_terms, twelfth_term=twelfth_term)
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

    def test_list_meetings_accepts_16_and_32_hex_only(self):
        rows = [
            ("第12屆第03次定期大會", "警政衛生", "警政衛生部門質詢第01組",
             "105/04/20", "A" * 15),
            ("第12屆第03次定期大會", "警政衛生", "警政衛生部門質詢第02組",
             "105/04/20", SN_T1),
            ("第12屆第03次定期大會", "警政衛生", "警政衛生部門質詢第03組",
             "105/04/21", "B" * 17),
            ("第12屆第03次定期大會", "警政衛生", "警政衛生部門質詢第04組",
             "105/04/21", "C" * 31),
            ("第13屆第08次定期大會", "警政衛生", "警政衛生部門質詢第10組",
             "111/11/07", "E" * 32),
            ("第12屆第03次定期大會", "警政衛生", "警政衛生部門質詢第05組",
             "105/04/21", "D" * 33),
            ("第12屆第03次定期大會", "警政衛生", "警政衛生部門質詢第06組",
             "105/04/22", "G" * 32),
        ]
        meetings = list_meetings(list_page(rows))
        self.assertEqual({meeting["sn"] for meeting in meetings},
                         {SN_T1, "E" * 32})

    def test_twelfth_police_meeting_read(self):
        """A 警政衛生 row dated 105/04/20 on the all-terms list is read
        in the 12th-term window and produces one council_qa record."""
        row = ("第12屆第03次定期大會", "警政衛生", "警政衛生部門質詢第03組",
               "105/04/20", SN_MID)
        pages, pdf_urls = self.build_pages(
            {OLDER_LIST_URL: [[row], []]})
        source, adapter, _ = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True,
            twelfth_term=True)
        records, _ = adapter.fetch(source, None)
        found = [record for record in records
                 if record["official_url"] == pdf_urls[SN_MID]]
        self.assertEqual(len(found), 1)
        record = found[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["event_date"], "2016-04-20")
        self.assertEqual(record["case_number"],
                         "第12屆第03次定期大會 警政衛生部門質詢")
        self.assertEqual(record["proposer"], "許淑華")
        self.assertEqual(record["official_url"], pdf_urls[SN_MID])
        self.assertLessEqual(
            len(record["title"]) - len("許淑華議員問警察局："), 120)
        self.assertLessEqual(len(record["outcome"]), 120)
        self.assertIn(
            "TPE oral 12th term: window 0 of 1; police Q&A: 1",
            adapter.warnings)

    def test_twelfth_meeting_without_police_yields_no_record(self):
        row = ("第12屆第03次定期大會", "警政衛生", "警政衛生部門質詢第03組",
               "105/04/20", SN_MID)
        pages, _ = self.build_pages(
            {OLDER_LIST_URL: [[row], []]},
            transcripts={SN_MID: (
                "質詢日期：中華民國 105年 4月 20日 \n"
                "許議員淑華： \n  請問食安把關如何？ \n"
                "衛生局黃局長建華： \n  都有標準的流程。 \n")})
        source, adapter, _ = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True,
            twelfth_term=True)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertIn(
            "TPE oral 12th term: window 0 of 1; police Q&A: 0",
            adapter.warnings)

    def test_twelfth_general_meeting_read(self):
        """A 市政總質詢 row dated 106/05/10 on the all-terms 大會 list
        is read in the general 12th-term window."""
        row = ("第12屆第04次定期大會", "大會", "市政總質詢第03組",
               "106/05/10", SN_12G)
        pages, pdf_urls = self.build_pages(
            {GENERAL_OLDER_LIST_URL: [[row], []]},
            transcripts={SN_12G: general_transcript()})
        source, adapter, _ = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True,
            twelfth_term=True)
        records, _ = adapter.fetch(source, None)
        found = [record for record in records
                 if record["official_url"] == pdf_urls[SN_12G]]
        self.assertEqual(len(found), 1)
        self.assertTrue(found[0]["case_number"].endswith("市政總質詢"))
        self.assertEqual(found[0]["event_date"], "2017-05-10")
        self.assertIn(
            "TPE oral general 12th term: window 0 of 1; police Q&A: 1",
            adapter.warnings)

    def test_boundary_dates(self):
        """103/12/24 is never opened; 103/12/25, 105/04/20 and
        107/12/24 read in the 12th-term window; 107/12/25 reads in the
        existing older-term window; a row name without 質詢 is never
        opened."""
        pages, pdf_urls = self.build_pages(
            {OLDER_LIST_URL: [[
                ("第12屆第01次定期大會", "警政衛生",
                 "警政衛生部門質詢第00組", "103/12/24", SN_BEFORE),
                ("第12屆第01次定期大會", "警政衛生",
                 "警政衛生部門質詢第01組", "103/12/25", SN_START),
                ("第12屆第03次定期大會", "警政衛生",
                 "警政衛生部門質詢第03組", "105/04/20", SN_MID),
                ("第12屆第03次定期大會", "警政衛生",
                 "警政衛生委員會考察", "105/04/21", SN_CHECK),
                ("第12屆第08次定期大會", "警政衛生",
                 "警政衛生部門質詢第20組", "107/12/24", SN_END),
                ("第13屆第01次定期大會", "警政衛生",
                 "警政衛生部門質詢第01組", "107/12/25", SN_MIN13)], []]})
        source, adapter, mock_response = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True,
            twelfth_term=True)
        records, _ = adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertNotIn(detail_url(SN_BEFORE), opened)
        self.assertNotIn(pdf_urls[SN_BEFORE], opened)
        self.assertNotIn(detail_url(SN_CHECK), opened)
        self.assertNotIn(pdf_urls[SN_CHECK], opened)
        self.assertIn(pdf_urls[SN_START], opened)
        self.assertIn(pdf_urls[SN_MID], opened)
        self.assertIn(pdf_urls[SN_END], opened)
        self.assertIn(pdf_urls[SN_MIN13], opened)
        by_url = {record["official_url"]: record
                  for record in records}
        self.assertEqual(by_url[pdf_urls[SN_MID]]["event_date"],
                         "2016-04-20")
        self.assertIn(
            "TPE oral 12th term: window 0 of 1; police Q&A: 3",
            adapter.warnings)
        self.assertIn(
            "TPE oral older term: window 0 of 1; police Q&A: 1",
            adapter.warnings)

        source, adapter, mock_response = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True)
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertNotIn(detail_url(SN_MID), opened)
        self.assertNotIn(pdf_urls[SN_MID], opened)
        self.assertIn(pdf_urls[SN_MIN13], opened)
        self.assertFalse(any("12th term" in warning
                             for warning in adapter.warnings))

    def test_twelfth_rotation_covers_term_over_days(self):
        rows = [("第12屆第03次定期大會", "警政衛生",
                 "警政衛生部門質詢第01組", "105/04/20", SN_T1),
                ("第12屆第03次定期大會", "警政衛生",
                 "警政衛生部門質詢第02組", "105/04/21", SN_T2),
                ("第12屆第03次定期大會", "警政衛生",
                 "警政衛生部門質詢第03組", "105/04/22", SN_T3)]
        pages, pdf_urls = self.build_pages(
            {OLDER_LIST_URL: [rows, []]})
        read_per_day = []
        for ordinal in (738000, 738001, 738002):
            source, adapter, mock_response = self.adapter(
                pages, today=date.fromordinal(ordinal),
                older_terms=True, twelfth_term=True)
            with patch.object(TpeOralAdapter, "TWELFTH_PER_RUN", 1):
                adapter.fetch(source, None)
            read_per_day.append(
                [url for url in self.page_urls(mock_response)
                 if "DownloadFile" in url])
        for day in read_per_day:
            self.assertEqual(len(day), 1)
        self.assertEqual({day[0] for day in read_per_day},
                         {pdf_urls[sn] for sn in (SN_T1, SN_T2, SN_T3)})

    def test_twelfth_read_does_not_change_existing_windows(self):
        """With 12th-, 13th- and 14th-term meetings present, the opened
        13th/14th-term PDFs and the existing warnings are identical
        with twelfth_term on or off."""
        list_rows = {
            LIST_URL: [[
                ("第14屆第08次定期大會", "警政衛生",
                 "警政衛生部門質詢第13組", "115/08/14", SN_14P)], []],
            OLDER_LIST_URL: [[
                ("第12屆第03次定期大會", "警政衛生",
                 "警政衛生部門質詢第03組", "105/04/20", SN_MID),
                ("第13屆第08次定期大會", "警政衛生",
                 "警政衛生部門質詢第10組", "111/11/07", SN_13P)], []],
            GENERAL_LIST_URL: [[
                ("第14屆第08次定期大會", "大會",
                 "市政總質詢第1組", "115/10/15", SN_14G)], []],
            GENERAL_OLDER_LIST_URL: [[
                ("第12屆第04次定期大會", "大會",
                 "市政總質詢第03組", "106/05/10", SN_12G),
                ("第13屆第08次定期大會", "大會",
                 "市政總質詢第09組", "111/11/09", SN_13G)], []]}
        transcripts = {SN_14G: general_transcript(),
                       SN_13G: general_transcript(),
                       SN_12G: general_transcript()}
        pages, pdf_urls = self.build_pages(list_rows,
                                           transcripts=transcripts)
        prefixes = ("TPE oral transcripts read", "TPE oral older term",
                    "TPE oral general transcripts read")
        compared = []
        for flag in (False, True):
            source, adapter, mock_response = self.adapter(
                pages, today=date.fromordinal(738000),
                older_terms=True, twelfth_term=flag)
            adapter.fetch(source, None)
            opened = set(self.page_urls(mock_response))
            existing_pdfs = {pdf_urls[sn] for sn in
                             (SN_14P, SN_13P, SN_14G, SN_13G)
                             if pdf_urls[sn] in opened}
            warnings = [warning for warning in adapter.warnings
                        if warning.startswith(prefixes)]
            compared.append((existing_pdfs, warnings))
        self.assertEqual(compared[0], compared[1])
        self.assertEqual(len(compared[0][0]), 4)
        self.assertEqual(len(compared[0][1]), 3)

    def test_failing_twelfth_pdf_warns_and_keeps_others(self):
        rows = [("第12屆第03次定期大會", "警政衛生",
                 "警政衛生部門質詢第01組", "105/04/20", SN_T1),
                ("第12屆第03次定期大會", "警政衛生",
                 "警政衛生部門質詢第02組", "105/04/21", SN_T2)]
        pages, pdf_urls = self.build_pages(
            {OLDER_LIST_URL: [rows, []]})
        broken = pdf_urls[SN_T1]
        source, adapter, _ = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True,
            twelfth_term=True, failing={broken})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["official_url"], pdf_urls[SN_T2])
        self.assertTrue(any(
            warning.startswith("TPE oral PDF fetch failed")
            and broken in warning
            for warning in adapter.warnings))

    def test_no_qry_without_older_terms_or_today(self):
        row = ("第12屆第03次定期大會", "警政衛生",
               "警政衛生部門質詢第03組", "105/04/20", SN_MID)
        pages, _ = self.build_pages(
            {LIST_URL: [[
                ("第14屆第08次定期大會", "警政衛生",
                 "警政衛生部門質詢第13組", "115/08/14", SN_14P)], []],
             OLDER_LIST_URL: [[row], []]})

        source, adapter, mock_response = self.adapter(
            pages, today=date.fromordinal(738000),
            twelfth_term=True)
        adapter.fetch(source, None)
        self.assertFalse(any("_qry=" in url
                             for url in self.page_urls(mock_response)))

        source, adapter, mock_response = self.adapter(
            pages, older_terms=True, twelfth_term=True)
        adapter.fetch(source, None)
        self.assertFalse(any("_qry=" in url
                             for url in self.page_urls(mock_response)))

    def test_twelfth_term_must_be_bool(self):
        for value in ("yes", 1, None):
            with self.assertRaises(ValueError):
                TpeOralAdapter(oral_source(copy.deepcopy(TPE)),
                               session=Mock(headers={}),
                               twelfth_term=value)


class NationalSyncTwelfthTermTests(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location(
            "national_sync_twelfth_term",
            Path(ROOT) / "scripts/national-sync.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        self.cli = module

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"tpe_oral": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-COUNCIL-TPE-ORAL": "tpe_oral"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-TPE-ORAL", "status": "OK",
                    "exit_code": 0, "warnings": []}), \
                patch.dict(self.cli.os.environ,
                           {"NATIONAL_RUNNER": TPE["runner"]}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor

    def test_daily_run_passes_twelfth_term(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TPE-ORAL", "--dry-run"])
        self.assertEqual(code, 0)
        self.assertIs(constructor.call_args.kwargs["twelfth_term"], True)

    def test_backfill_run_omits_twelfth_term(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TPE-ORAL", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        self.assertNotIn("twelfth_term", constructor.call_args.kwargs)


if __name__ == "__main__":
    unittest.main()
