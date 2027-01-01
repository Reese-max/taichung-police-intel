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

from national.adapters.tpe_oral import (LIST_URL, OLDER_LIST_URL,
                                        TpeOralAdapter, oral_source)
from national.store import ROOT
from national.tpe_oral import START_DATE

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
TPE = SOURCES["N-COUNCIL-TPE"]

SN_CUR = "231C3DA01AD8D4A77ACEFEA61075351A"
SN_OLD1 = "22C5D276654A0E7C45332E7EE360E8DB"
SN_OLD2 = "33C5D276654A0E7C45332E7EE360E8DC"
SN_OLD3 = "44C5D276654A0E7C45332E7EE360E8DD"
SN_MIN = "55C5D276654A0E7C45332E7EE360E8DE"
SN_MAX = "66C5D276654A0E7C45332E7EE360E8DF"
SN_START = "77C5D276654A0E7C45332E7EE360E8E0"
SN_BEFORE = "88C5D276654A0E7C45332E7EE360E8E1"

QUESTION = "請問警察局行人穿越道的取締標準為何，如何認定要開單？"
ANSWER = "向議員報告，各類行人穿越道都依規定執法取締，標準一致。"
HEADER = """警政衛生部門質詢第 10組
質詢對象：警政衛生部門有關各單位
質詢議員：李建昌 許淑華 簡舒培 陳賢蔚
"""


class TpeOralOlderTermTests(unittest.TestCase):
    def detail_url(self, sn):
        return ("https://www.tcc.gov.tw/MeetingMinutesDetail.aspx"
                "?n=13535&GrpKind=3&FileGrpKindSN=" + sn)

    def pdf_url(self, name):
        return ("https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx"
                "?FileName=" + quote(name + ".pdf")
                + "&FilePath=pdf/&FileGrpKind=3")

    def list_page(self, rows):
        body = ""
        for session, name, date_text, sn in rows:
            body += ("<tr><td><span>" + session + "</span></td>"
                     "<td><span>警政衛生</span></td>"
                     "<td><span><a href=\"MeetingMinutesDetail.aspx"
                     "?n=13535&GrpKind=3&FileGrpKindSN=" + sn + "\">"
                     + name + "</a></span></td>"
                     "<td><span>" + date_text + "</span></td></tr>")
        return "<html><body><table>" + body + "</table></body></html>"

    def detail_page(self, names):
        items = ""
        for name in names:
            items += ('<li class="doc"><a href="https://obasfront.tcc.gov.tw'
                      '/Agenda/DownloadFile.aspx?FileName='
                      + quote(name + ".doc")
                      + '&FilePath=&FileGrpKind=3">doc</a></li>'
                      '<li class="pdf"><a href="https://obasfront.tcc.gov.tw'
                      '/Agenda/DownloadFile.aspx?FileName='
                      + quote(name + ".pdf")
                      + '&FilePath=pdf/&FileGrpKind=3">pdf</a></li>')
        return "<html><body><ul>" + items + "</ul></body></html>"

    def transcript(self, question=QUESTION, answer=ANSWER,
                   date_line="質詢日期：中華民國 115年 8月 14日 \n"):
        return (HEADER + date_line
                + "主席(張議員志豪)： \n  大家午安，現在繼續進行質詢。 \n"
                + "許議員淑華： \n  " + question + " \n"
                + "警察局林局長炎田： \n  " + answer + " \n")

    def adapter(self, pages, today=None, failing=None, stored=None,
                **kwargs):
        source = oral_source(copy.deepcopy(TPE))
        adapter = TpeOralAdapter(
            source, session=Mock(headers={}), today=today,
            stored_outcomes=stored, **kwargs)
        failing = failing or set()

        def respond(url, *, max_bytes, output_file=None, **kw):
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

    def iso_of(self, date_text):
        year, month, day = (int(part) for part in date_text.split("/"))
        if year < 1000:
            year += 1911
        return "%04d-%02d-%02d" % (year, month, day)

    def build_pages(self, meetings, parts_per_meeting=1):
        """meetings: [(session, name, roc_date, sn)]; one detail + N pdfs
        each. As on the site, only >=START_DATE rows appear on the
        default list; older rows live on the ascending _qry all-terms
        list."""
        rows_cur = []
        rows_old = []
        pages = {}
        pdf_urls = {}
        for session, name, date_text, sn in meetings:
            if self.iso_of(date_text) >= START_DATE:
                rows_cur.append((session, name, date_text, sn))
            else:
                rows_old.append((session, name, date_text, sn))
            names = ["13108警部門%s-%d" % (sn[:4], i + 1)
                     for i in range(parts_per_meeting)]
            pages[self.detail_url(sn)] = self.detail_page(names)
            for i, pdf_name in enumerate(names):
                pages[self.pdf_url(pdf_name)] = self.transcript()
                pdf_urls[sn] = self.pdf_url(pdf_name)
        pages[LIST_URL + "&page=1&PageSize=100"] = self.list_page(rows_cur)
        pages[LIST_URL + "&page=2&PageSize=100"] = self.list_page([])
        pages[OLDER_LIST_URL + "&page=1&PageSize=100"] = self.list_page(
            rows_old)
        pages[OLDER_LIST_URL + "&page=2&PageSize=100"] = self.list_page([])
        return pages, pdf_urls

    def test_older_meeting_read_with_older_terms(self):
        meetings = [("第14屆第08次定期大會", "警政衛生部門質詢第13組",
                     "115/08/14", SN_CUR),
                    ("第13屆第08次定期大會", "警政衛生部門質詢第10組",
                     "111/11/07", SN_OLD1)]
        pages, pdf_urls = self.build_pages(meetings)
        pages[pdf_urls[SN_OLD1]] = self.transcript(
            date_line="質詢日期：中華民國 111年 11月 7日 \n")
        source, adapter, _ = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True)
        records, _ = adapter.fetch(source, None)
        found = [record for record in records
                 if record["official_url"] == pdf_urls[SN_OLD1]]
        self.assertEqual(len(found), 1)
        record = found[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["event_date"], "2022-11-07")
        self.assertEqual(record["proposer"], "許淑華")
        self.assertTrue(record["authority"].startswith("警察局"))
        self.assertIn("第13屆第08次定期大會", record["case_number"])
        self.assertEqual(record["official_url"], pdf_urls[SN_OLD1])

    def test_older_meeting_skipped_without_older_terms(self):
        meetings = [("第14屆第08次定期大會", "警政衛生部門質詢第13組",
                     "115/08/14", SN_CUR),
                    ("第13屆第08次定期大會", "警政衛生部門質詢第10組",
                     "111/11/07", SN_OLD1)]
        pages, pdf_urls = self.build_pages(meetings)
        source, adapter, mock_response = self.adapter(
            pages, today=date.fromordinal(738000))
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertNotIn(self.detail_url(SN_OLD1), opened)
        self.assertNotIn(pdf_urls[SN_OLD1], opened)
        self.assertFalse(any(url.startswith(OLDER_LIST_URL)
                             for url in opened))
        self.assertIn(pdf_urls[SN_CUR], opened)

    def test_boundary_dates(self):
        meetings = [("第12屆第08次定期大會", "警政衛生部門質詢第20組",
                     "107/12/24", SN_BEFORE),
                    ("第13屆第01次定期大會", "警政衛生部門質詢第01組",
                     "107/12/25", SN_MIN),
                    ("第13屆第08次定期大會", "警政衛生部門質詢第22組",
                     "111/12/24", SN_MAX),
                    ("第14屆第01次定期大會", "警政衛生部門質詢第01組",
                     "111/12/25", SN_START)]
        pages, pdf_urls = self.build_pages(meetings)
        source, adapter, mock_response = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True)
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertNotIn(self.detail_url(SN_BEFORE), opened)
        self.assertNotIn(pdf_urls[SN_BEFORE], opened)
        self.assertIn(pdf_urls[SN_MIN], opened)
        self.assertIn(pdf_urls[SN_MAX], opened)
        self.assertIn(pdf_urls[SN_START], opened)

    def test_older_rotation_covers_term_over_days(self):
        meetings = [("第13屆第08次定期大會", "警政衛生部門質詢第10組",
                     "111/11/07", SN_OLD1),
                    ("第13屆第08次定期大會", "警政衛生部門質詢第11組",
                     "111/11/08", SN_OLD2),
                    ("第13屆第08次定期大會", "警政衛生部門質詢第12組",
                     "111/11/09", SN_OLD3)]
        pages, pdf_urls = self.build_pages(meetings)
        read_per_day = []
        for ordinal in (738000, 738001, 738002):
            source, adapter, mock_response = self.adapter(
                pages, today=date.fromordinal(ordinal),
                older_terms=True)
            with patch.object(TpeOralAdapter, "OLDER_PER_RUN", 1):
                adapter.fetch(source, None)
            read_per_day.append(
                [url for url in self.page_urls(mock_response)
                 if "DownloadFile" in url])
        for day in read_per_day:
            self.assertEqual(len(day), 1)
        self.assertEqual({day[0] for day in read_per_day},
                         set(pdf_urls.values()))

    def test_older_meetings_do_not_shift_current_windows(self):
        current = [("第14屆第08次定期大會", "警政衛生部門質詢第13組",
                    "115/08/14", SN_CUR),
                   ("第14屆第06次定期大會", "警政衛生部門質詢第13組",
                    "114/11/25", SN_MIN),
                   ("第14屆第04次定期大會", "警政衛生部門質詢第15組",
                    "113/10/24", SN_MAX)]
        older = [("第13屆第08次定期大會", "警政衛生部門質詢第10組",
                  "111/11/07", SN_OLD1),
                 ("第13屆第08次定期大會", "警政衛生部門質詢第11組",
                  "111/11/08", SN_OLD2)]
        pages_a, pdf_a = self.build_pages(current)
        pages_b, pdf_b = self.build_pages(current + older)
        current_pdfs = []
        for pages, pdfs in ((pages_a, pdf_a), (pages_b, pdf_b)):
            source, adapter, mock_response = self.adapter(
                pages, today=date.fromordinal(738000),
                older_terms=True)
            with patch.object(TpeOralAdapter, "NEWEST", 1), \
                    patch.object(TpeOralAdapter, "ROTATION", 1):
                adapter.fetch(source, None)
            opened = self.page_urls(mock_response)
            current_pdfs.append(
                {pdfs[sn] for sn in (SN_CUR, SN_MIN, SN_MAX)
                 if pdfs[sn] in opened})
        self.assertEqual(current_pdfs[0], current_pdfs[1])

    def test_old_page_does_not_stop_walk_with_older_terms(self):
        """Ascending _qry walk: a page whose rows all predate
        OLDER_START_DATE, and one whose rows all predate START_DATE but
        not OLDER_START_DATE, must not stop it; the 13th-term row on a
        later page is read."""
        pages = {}
        for sn in (SN_OLD1, SN_OLD2):
            name = "13108警部門%s-1" % sn[:4]
            pages[self.detail_url(sn)] = self.detail_page([name])
            pages[self.pdf_url(name)] = self.transcript()
        pages[LIST_URL + "&page=1&PageSize=100"] = self.list_page([])
        pages[OLDER_LIST_URL + "&page=1&PageSize=100"] = self.list_page(
            [("第12屆第08次定期大會", "警政衛生委員會考察",
              "104/05/06", "AAC5D276654A0E7C45332E7EE360E8DA")])
        pages[OLDER_LIST_URL + "&page=2&PageSize=100"] = self.list_page(
            [("第13屆第08次定期大會", "警政衛生部門質詢第10組",
              "111/11/07", SN_OLD1)])
        pages[OLDER_LIST_URL + "&page=3&PageSize=100"] = self.list_page(
            [("第13屆第08次定期大會", "警政衛生部門質詢第11組",
              "111/11/08", SN_OLD2)])
        pages[OLDER_LIST_URL + "&page=4&PageSize=100"] = self.list_page([])
        source, adapter, mock_response = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True)
        adapter.fetch(source, None)
        self.assertIn(self.pdf_url("13108警部門%s-1" % SN_OLD2[:4]),
                      self.page_urls(mock_response))

        source, adapter, mock_response = self.adapter(
            pages, today=date.fromordinal(738000))
        adapter.fetch(source, None)
        self.assertFalse(any(url.startswith(OLDER_LIST_URL)
                             for url in self.page_urls(mock_response)))

    def test_qry_page_all_current_term_stops_older_walk(self):
        """On the ascending all-terms list a page whose rows were all
        seen on the default list ends the walk: later pages are never
        requested, and boundary-page rows still count."""
        meetings = [("第13屆第08次定期大會", "警政衛生部門質詢第10組",
                     "111/11/07", SN_OLD1)]
        pages, pdf_urls = self.build_pages(meetings)
        pages[LIST_URL + "&page=1&PageSize=100"] = self.list_page(
            [("第14屆第01次定期大會", "警政衛生部門質詢第01組",
              "112/04/18", SN_CUR)])
        name = "14101警部門%s-1" % SN_CUR[:4]
        pages[self.detail_url(SN_CUR)] = self.detail_page([name])
        pages[self.pdf_url(name)] = self.transcript()
        pages[OLDER_LIST_URL + "&page=2&PageSize=100"] = self.list_page(
            [("第14屆第01次定期大會", "警政衛生部門質詢第01組",
              "112/04/18", SN_CUR)])
        pages[OLDER_LIST_URL + "&page=3&PageSize=100"] = self.list_page(
            [("第13屆第08次定期大會", "警政衛生部門質詢第11組",
              "111/11/09", SN_OLD2)])
        source, adapter, mock_response = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True)
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertNotIn(OLDER_LIST_URL + "&page=3&PageSize=100", opened)
        self.assertIn(pdf_urls[SN_OLD1], opened)
        self.assertIn(self.pdf_url(name), opened)

    def test_older_meeting_without_police_yields_no_record(self):
        meetings = [("第13屆第08次定期大會", "警政衛生部門質詢第10組",
                     "111/11/07", SN_OLD1)]
        pages, pdf_urls = self.build_pages(meetings)
        pages[pdf_urls[SN_OLD1]] = (
            "質詢日期：中華民國 111年 11月 7日 \n"
            "許議員淑華： \n  請問食安把關如何？ \n"
            "衛生局黃局長建華： \n  都有標準的流程。 \n")
        source, adapter, _ = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])

    def test_failing_older_pdf_warns_and_keeps_others(self):
        meetings = [("第13屆第08次定期大會", "警政衛生部門質詢第10組",
                     "111/11/07", SN_OLD1),
                    ("第13屆第08次定期大會", "警政衛生部門質詢第11組",
                     "111/11/08", SN_OLD2)]
        pages, pdf_urls = self.build_pages(meetings)
        broken = pdf_urls[SN_OLD1]
        source, adapter, _ = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True,
            failing={broken})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["official_url"], pdf_urls[SN_OLD2])
        self.assertTrue(any(broken in warning
                            for warning in adapter.warnings))

    def test_older_term_warning_text_and_absence(self):
        meetings = [("第13屆第08次定期大會", "警政衛生部門質詢第10組",
                     "111/11/07", SN_OLD1),
                    ("第13屆第08次定期大會", "警政衛生部門質詢第11組",
                     "111/11/08", SN_OLD2)]
        pages, pdf_urls = self.build_pages(meetings)
        source, adapter, _ = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True)
        with patch.object(TpeOralAdapter, "OLDER_PER_RUN", 1):
            adapter.fetch(source, None)
        self.assertIn(
            "TPE oral older term: window 0 of 2; police Q&A: 1",
            adapter.warnings)

        meetings = [("第14屆第08次定期大會", "警政衛生部門質詢第13組",
                     "115/08/14", SN_CUR)]
        pages, pdf_urls = self.build_pages(meetings)
        source, adapter, _ = self.adapter(
            pages, today=date.fromordinal(738000), older_terms=True)
        adapter.fetch(source, None)
        self.assertFalse(any("older term" in warning
                             for warning in adapter.warnings))

    def test_older_terms_must_be_bool(self):
        with self.assertRaises(ValueError):
            TpeOralAdapter(oral_source(copy.deepcopy(TPE)),
                           session=Mock(headers={}), older_terms="yes")

    def test_no_older_read_without_today(self):
        meetings = [("第13屆第08次定期大會", "警政衛生部門質詢第10組",
                     "111/11/07", SN_OLD1)]
        pages, pdf_urls = self.build_pages(meetings)
        source, adapter, mock_response = self.adapter(
            pages, older_terms=True)
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertNotIn(self.detail_url(SN_OLD1), opened)
        self.assertNotIn(pdf_urls[SN_OLD1], opened)
        self.assertFalse(any(url.startswith(OLDER_LIST_URL)
                             for url in opened))


class NationalSyncOlderTermTests(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location(
            "national_sync_older_term",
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

    def test_daily_run_passes_older_terms(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TPE-ORAL", "--dry-run"])
        self.assertEqual(code, 0)
        self.assertIs(constructor.call_args.kwargs["older_terms"], True)

    def test_backfill_run_omits_older_terms(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TPE-ORAL", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        self.assertNotIn("older_terms", constructor.call_args.kwargs)


if __name__ == "__main__":
    unittest.main()
