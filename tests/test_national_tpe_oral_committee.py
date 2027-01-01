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
from national.tpe_oral import meeting_label

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
TPE = SOURCES["N-COUNCIL-TPE"]

SN_C1 = "11C5D276654A0E7C45332E7EE360E8C1"
SN_C2 = "22C5D276654A0E7C45332E7EE360E8C2"
SN_C3 = "33C5D276654A0E7C45332E7EE360E8C3"
SN_QA = "44D5D276654A0E7C45332E7EE360E8D4"
SN_FIELD = "55E5D276654A0E7C45332E7EE360E8E5"
SN_OLD = "66F5D276654A0E7C45332E7EE360E8F6"
SN_NODATE = "77A5D276654A0E7C45332E7EE360E8A7"
SN_OLDER = "88B5D276654A0E7C45332E7EE360E8B8"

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


def committee_transcript(answerer="警察局林局長炎田"):
    """A committee-meeting transcript: no 質詢日期 line, so the list-row
    date is the record's event_date."""
    return ("警政衛生部門工作報告 \n"
            "主席(張議員志豪)： \n  大家午安，現在進行部門工作報告。 \n"
            "許議員淑華： \n  " + QUESTION + " \n"
            + answerer + "： \n  " + ANSWER + " \n")


def police_transcript():
    return ("警政衛生部門質詢第 13組 \n"
            "質詢日期：中華民國 115年 8月 14日 \n"
            "主席(張議員志豪)： \n  大家午安，現在繼續進行質詢。 \n"
            "許議員淑華： \n  " + QUESTION + " \n"
            "警察局林局長炎田： \n  " + ANSWER + " \n")


def committee_row(sn=SN_C1, date_text="115/05/06",
                  name="警政衛生部門工作報告1150506",
                  session="第14屆第08次定期大會"):
    return (session, "警政衛生", name, date_text, sn)


class TpeOralCommitteeTests(unittest.TestCase):
    def adapter(self, pages, today=None, failing=None, stored=None,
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

    def test_committee_meeting_read(self):
        """A committee row dated 115/05/06 yields one council_qa record
        under the 警政衛生委員會 label with the list-row date."""
        row = committee_row()
        pages, pdf_urls = self.build_pages({LIST_URL: [[row], []]})
        source, adapter, _ = self.adapter(pages, committee=True)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["case_number"],
                         "第14屆第08次定期大會 警政衛生委員會")
        self.assertEqual(record["event_date"], "2026-05-06")
        self.assertEqual(record["proposer"], "許淑華")
        self.assertTrue(record["authority"].startswith("警察局"))
        self.assertEqual(record["official_url"], pdf_urls[SN_C1])
        self.assertLessEqual(
            len(record["title"]) - len("許淑華議員問警察局："), 120)
        self.assertLessEqual(len(record["outcome"]), 120)
        self.assertIn(
            "TPE oral committee transcripts read: 1 of 1; "
            "police Q&A: 1", adapter.warnings)

    def test_prefixless_inquiry_row_opened_and_labeled(self):
        """A 專案小組調查<yymmdd>-N row carries no 警政衛生 in its name
        but is still on this committee's list: it is opened and its
        records are stored under the 警政衛生委員會 label."""
        row = committee_row(name="專案小組調查1150506-1")
        pages, pdf_urls = self.build_pages({LIST_URL: [[row], []]})
        source, adapter, mock_response = self.adapter(
            pages, committee=True)
        records, _ = adapter.fetch(source, None)
        self.assertIn(pdf_urls[SN_C1], self.page_urls(mock_response))
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["case_number"],
                         "第14屆第08次定期大會 警政衛生委員會")
        self.assertEqual(record["event_date"], "2026-05-06")
        self.assertEqual(record["official_url"], pdf_urls[SN_C1])
        self.assertIn(
            "TPE oral committee transcripts read: 1 of 1; "
            "police Q&A: 1", adapter.warnings)

    def test_field_old_and_undated_rows_never_opened(self):
        """A 考察 row, a committee row dated 111/10/05 and an undated
        committee row are never opened, also with older_terms=True."""
        rows = [
            committee_row(sn=SN_FIELD, date_text="115/05/10",
                          name="警政衛生委員會考察1150510"),
            committee_row(sn=SN_OLD, date_text="111/10/05",
                          name="警政衛生部門工作報告1111005",
                          session="第14屆第01次定期大會"),
            committee_row(sn=SN_NODATE, date_text="",
                          name="警政衛生分組審查"),
            committee_row(sn=SN_C1)]
        pages, pdf_urls = self.build_pages(
            {LIST_URL: [rows, []],
             OLDER_LIST_URL: [[
                 committee_row(sn=SN_OLDER, date_text="111/10/05",
                               name="警政衛生部門工作報告1111005",
                               session="第14屆第01次定期大會")], []]})
        for options in ({"committee": True},
                        {"committee": True, "older_terms": True}):
            source, adapter, mock_response = self.adapter(
                pages, today=date.fromordinal(738000), **options)
            adapter.fetch(source, None)
            opened = self.page_urls(mock_response)
            for sn in (SN_FIELD, SN_OLD, SN_NODATE, SN_OLDER):
                self.assertNotIn(detail_url(sn), opened)
                self.assertNotIn(pdf_urls[sn], opened)
            self.assertIn(pdf_urls[SN_C1], opened)

    def test_department_qa_row_keeps_label_and_opened_once(self):
        """A 警政衛生部門質詢第13組 row on the same list is read by the
        existing walk only: label and warning unchanged."""
        rows = [committee_row(),
                ("第14屆第08次定期大會", "警政衛生",
                 "警政衛生部門質詢第13組", "115/08/14", SN_QA)]
        pages, pdf_urls = self.build_pages(
            {LIST_URL: [rows, []]},
            transcripts={SN_QA: police_transcript()})
        source, adapter, mock_response = self.adapter(
            pages, committee=True)
        records, _ = adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertEqual(opened.count(detail_url(SN_QA)), 1)
        qa = [record for record in records
              if record["official_url"] == pdf_urls[SN_QA]]
        self.assertEqual(len(qa), 1)
        self.assertEqual(qa[0]["case_number"],
                         "第14屆第08次定期大會 警政衛生部門質詢")
        self.assertIn("TPE oral transcripts read: 1 of 1; "
                      "police Q&A: 1", adapter.warnings)

    def test_committee_false_equals_no_argument(self):
        """With committee=False the committee row is not opened and
        records, warnings and requested URLs match an adapter built
        without the argument."""
        pages, _ = self.build_pages({LIST_URL: [[
            committee_row(),
            ("第14屆第08次定期大會", "警政衛生",
             "警政衛生部門質詢第13組", "115/08/14", SN_QA)], []]},
            transcripts={SN_QA: police_transcript()})
        compared = []
        for options in ({"committee": False}, {}):
            source, adapter, mock_response = self.adapter(
                pages, **options)
            records, _ = adapter.fetch(source, None)
            compared.append((records, list(adapter.warnings),
                             self.page_urls(mock_response)))
        self.assertEqual(compared[0], compared[1])

    def test_committee_requests_same_list_urls(self):
        """committee=True requests exactly the same list-page URLs as
        committee=False."""
        pages, _ = self.build_pages({LIST_URL: [[
            committee_row()], []]})
        requested = []
        for options in ({"committee": True}, {"committee": False}):
            source, adapter, mock_response = self.adapter(
                pages, **options)
            adapter.fetch(source, None)
            requested.append([url for url in self.page_urls(mock_response)
                              if "MeetingMinutes.aspx" in url])
        self.assertEqual(requested[0], requested[1])
        self.assertEqual(len(requested[0]), 2)

    def test_committee_without_police_yields_no_record(self):
        """A committee transcript answered only by 衛生局/環保局 produces
        no record."""
        row = committee_row()
        pages, _ = self.build_pages(
            {LIST_URL: [[row], []]},
            transcripts={SN_C1: committee_transcript("衛生局黃局長建華")})
        source, adapter, _ = self.adapter(pages, committee=True)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertIn(
            "TPE oral committee transcripts read: 1 of 1; "
            "police Q&A: 0", adapter.warnings)

    def test_committee_rotation_reaches_every_meeting(self):
        """COMMITTEE_NEWEST=COMMITTEE_ROTATION=1 with three committee
        meetings: two consecutive days together open all three."""
        rows = [
            committee_row(sn=SN_C1, date_text="115/05/06",
                          name="警政衛生部門工作報告1150506"),
            committee_row(sn=SN_C2, date_text="114/10/21",
                          name="警政衛生部門工作報告1141021",
                          session="第14屆第06次定期大會"),
            committee_row(sn=SN_C3, date_text="113/10/17",
                          name="警政衛生部門工作報告1131017",
                          session="第14屆第04次定期大會")]
        pages, pdf_urls = self.build_pages({LIST_URL: [rows, []]})
        read_all = []
        for ordinal in (738000, 738001):
            source, adapter, mock_response = self.adapter(
                pages, today=date.fromordinal(ordinal),
                committee=True)
            with patch.object(TpeOralAdapter, "COMMITTEE_NEWEST", 1), \
                    patch.object(TpeOralAdapter, "COMMITTEE_ROTATION", 1):
                adapter.fetch(source, None)
            read_all.extend(url for url in self.page_urls(mock_response)
                            if "DownloadFile" in url)
        self.assertEqual(set(read_all),
                         {pdf_urls[sn] for sn in (SN_C1, SN_C2, SN_C3)})

    def test_committee_stale_id_retracted_and_failed_part_keeps_rows(self):
        """A stored id the re-read committee PDF no longer produces is
        retracted; when that PDF fails to download nothing is
        withdrawn."""
        row = committee_row()
        pages, pdf_urls = self.build_pages({LIST_URL: [[row], []]})
        stale_id = "tpe-oral:" + SN_C1[:4] + "-1:99"
        stored = [(stale_id, "舊答復"), ("tpe-oral:other:1", "x")]
        source, adapter, _ = self.adapter(
            pages, stored=stored, committee=True)
        adapter.fetch(source, None)
        self.assertIn(stale_id, adapter.retracted_ids)
        self.assertNotIn("tpe-oral:other:1", adapter.retracted_ids)

        source, adapter, _ = self.adapter(
            pages, failing={pdf_urls[SN_C1]}, stored=stored,
            committee=True)
        adapter.fetch(source, None)
        self.assertEqual(adapter.retracted_ids, [])

    def test_committee_must_be_bool(self):
        for value in ("yes", 1, None):
            with self.assertRaises(ValueError):
                TpeOralAdapter(oral_source(copy.deepcopy(TPE)),
                               session=Mock(headers={}), committee=value)


class MeetingLabelCommitteeTests(unittest.TestCase):
    def test_labels(self):
        self.assertEqual(meeting_label(None), "警政衛生部門質詢")
        self.assertEqual(meeting_label(""), "警政衛生部門質詢")
        self.assertEqual(meeting_label("警政衛生部門質詢第13組"),
                         "警政衛生部門質詢")
        self.assertEqual(meeting_label("警政衛生部門工作報告1150506"),
                         "警政衛生委員會")
        self.assertEqual(meeting_label("警政衛生專案報告1150806"),
                         "警政衛生委員會")
        self.assertEqual(meeting_label("警政衛生分組審查1131219"),
                         "警政衛生委員會")
        self.assertEqual(meeting_label("警政衛生專案小組調查1150506-1"),
                         "警政衛生委員會")
        self.assertEqual(meeting_label("市政總質詢第1組"), "市政總質詢")
        self.assertEqual(meeting_label("市長施政報告質詢第3組"),
                         "市長施政報告質詢")
        self.assertEqual(meeting_label("第3組"), "大會質詢")


class NationalSyncCommitteeTests(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location(
            "national_sync_committee",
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

    def test_daily_run_passes_committee(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TPE-ORAL", "--dry-run"])
        self.assertEqual(code, 0)
        self.assertIs(constructor.call_args.kwargs["committee"], True)

    def test_backfill_run_omits_committee(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TPE-ORAL", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        self.assertNotIn("committee", constructor.call_args.kwargs)


class CouncilTypeCommitteeTests(unittest.TestCase):
    def test_committee_label_in_other_of_general_and_business(self):
        text = (Path(ROOT) / "workers/query-gateway/src"
                / "national-council-type.js").read_text(
                    encoding="utf-8")
        lines = {name: next(
            line for line in text.splitlines()
            if line.strip().startswith(name + ":"))
            for name in ("general", "business")}
        for line in lines.values():
            other = line.split("other:", 1)[1]
            self.assertIn('"警政衛生委員會"', other)


if __name__ == "__main__":
    unittest.main()
