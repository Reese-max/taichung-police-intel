"""2nd-term (2014-2018) plenary 質詢 transcripts: a daily run reads two
rotating term-2 regular sessions after the 4th- and 3rd-term walks."""
import contextlib
import copy
import importlib.util
import io
import json
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import Mock, patch

import requests

from national.adapters.ntp_record import (
    INDEX_URL,
    OLDER_TERM_LIST_URL,
    SECOND_TERM_LIST_URL,
    NtpRecordAdapter,
    record_source,
)
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
NWT = SOURCES["N-COUNCIL-NWT"]

B41 = "496a0400-7cf8-4d46-819b-32bbe1753a02"
B42 = "b8947ba9-4a7d-4b61-b855-67aad413e924"
B38 = "0145f45c-c787-4e74-946d-78ddbd5c0a51"
B37 = "8dd1637f-38cb-467a-a7a8-c9f2792e01ea"
B28 = "28e8b8c8-59a6-4947-9f15-1bf5a9327928"
B22 = "22e2b2c2-59a6-4947-9f15-1bf5a9327922"
REC27 = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
         "?cBookAgendaID=21bebd50-59a6-4947-9f15-1bf5a9327948")
REC25 = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
         "?cBookAgendaID=340136b8-027e-4868-892e-0e61176e1da7")
PDF2 = ("https://ntpbook.ntp.gov.tw/Mam/BookAgendaAnnex/201510/"
        "4d8e8bfd-3842-4d24-8eb0-8c86d01f406a.pdf")


def index_page(books):
    links = "".join(
        '<a href="/Home/BookAgenda?cBookMdslID=' + book_id
        + '"><p class="list-group-item-text">' + label + "</p></a>"
        for book_id, label in books)
    return ('<html><body><div id="div_BookMdsl"><div class="list-group">'
            + links + "</div></div></body></html>")


def agenda_url(book_id):
    return ("https://ntpbook.ntp.gov.tw/Home/BookAgenda?cBookMdslID="
            + book_id)


def row(date, name, agenda_id, pdf=None):
    pdf_cell = ("<td><p><a href=\"" + pdf + "\">摘要紀錄</a></p></td>"
                if pdf else "<td></td>")
    return ("<tr><td>" + date + "</td><td>三</td><td></td><td>" + name
            + "</td><td></td>" + pdf_cell
            + "<td><a href=\"/Home/BookAgenda/ViewRecord?cBookAgendaID="
            + agenda_id + "\">會議紀錄</a></td><td></td></tr>")


def transcript_page(body):
    return ('<html><body><h6>第2屆第2次定期會會議紀錄</h6>'
            '<table id="table_AVRec">' + body + '</table></body></html>')


def turn(label, text):
    return ('<tr><td style="white-space: nowrap;" valign="top">' + label
            + '：</td><td data-voxel-avrecb="ParaDesc">' + text + '</td></tr>')


QUESTION = "請問警察局行人穿越道的取締標準為何，如何認定要開單？"
ANSWER = "行人穿越道，是，各類的行人穿越道都依規定執法取締。"


def hu_transcript(question=QUESTION, attendance=False):
    return transcript_page(
        ("<tr><td>出席</td><td>警察局局長胡木源</td></tr>"
         if attendance else "")
        + turn("主　　　席", "宣布開議。")
        + turn("廖議員裕德", question)
        + turn("胡局長木源", ANSWER))


def fire_transcript():
    return transcript_page(
        "<tr><td>出席</td><td>消防局局長黃德清</td></tr>"
        + turn("廖議員裕德", "消防車輛老舊更新的期程為何？")
        + turn("黃局長德清", "目前已編列預算分三年汰換完成，經費無虞。"))


def term2_list(sessions=(8, 2), book_ids=(B28, B22), extra=""):
    items = [{"Text": "第2屆第{}次定期會".format(number), "Value": book_id}
             for number, book_id in zip(sessions, book_ids)]
    return json.dumps(items, ensure_ascii=False) + extra


def term3_list(sessions=(8, 7)):
    items = [{"Text": "第3屆第{}次定期會".format(number), "Value": book_id}
             for number, book_id in zip(sessions, (B38, B37))]
    return json.dumps(items, ensure_ascii=False)


class NtpRecordSecondTermAdapterTests(unittest.TestCase):
    def adapter(self, today=None, older_terms=False, second_term=False,
                pages=None, failing=None):
        source = record_source(copy.deepcopy(NWT))
        adapter = NtpRecordAdapter(source, session=Mock(headers={}),
                                   today=today, older_terms=older_terms,
                                   second_term=second_term)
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

    def base_pages(self):
        """Two 4th-term sessions with one 質詢 transcript each."""
        rec4 = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
                "?cBookAgendaID=1fe86a82-deb8-4e2d-8cdd-b666262d4def")
        pages = {
            INDEX_URL: index_page([(B41, "第4屆第8次定期會"),
                                   (B42, "第4屆第7次定期會")]),
            agenda_url(B41): ("<html><body><table>"
                              + row("115-09-16", "市政總質詢",
                                    "1fe86a82-deb8-4e2d-8cdd-b666262d4def")
                              + "</table></body></html>"),
            agenda_url(B42): ("<html><body><table>"
                              + row("115-06-03", "市政總質詢",
                                    "cd71daff-e19c-41cb-938b-8f9bb0dc7d96")
                              + "</table></body></html>"),
            rec4: transcript_page(
                "<tr><td>出席</td><td>警察局局長方仰寧</td></tr>"
                + turn("林議員國春", QUESTION)
                + turn("方局長仰寧", ANSWER)),
            ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
             "?cBookAgendaID=cd71daff-e19c-41cb-938b-8f9bb0dc7d96"):
                transcript_page(
                    "<tr><td>出席</td><td>警察局局長方仰寧</td></tr>"
                    + turn("林議員國春", QUESTION)
                    + turn("方局長仰寧", ANSWER)),
        }
        return pages

    def second_term_pages(self, rec2_body, other_row=""):
        pages = self.base_pages()
        pages[SECOND_TERM_LIST_URL] = term2_list()
        pages[agenda_url(B28)] = ("<html><body><table>" + other_row
                                  + "</table></body></html>")
        pages[agenda_url(B22)] = ("<html><body><table>"
                                  + row("104-10-27", "市政總質詢",
                                        "21bebd50-59a6-4947-9f15-1bf5a9327948",
                                        PDF2)
                                  + "</table></body></html>")
        pages[REC27] = rec2_body
        return pages

    def test_two_term2_sessions_police_qa(self):
        pages = self.second_term_pages(
            hu_transcript(),
            other_row=row("107-09-25", "市政總質詢",
                          "340136b8-027e-4868-892e-0e61176e1da7"))
        pages[REC25] = fire_transcript()
        source, adapter, mock_response = self.adapter(
            today=date(2026, 12, 31), second_term=True, pages=pages)
        with patch("national.adapters.ntp_record.pdf_pages",
                   return_value=["列 席：警察局局長胡木源"]):
            records, _ = adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        agenda_reads = [url for url in opened if "cBookMdslID" in url]
        self.assertEqual(agenda_reads, [
            agenda_url(B41), agenda_url(B42),
            agenda_url(B28), agenda_url(B22)])
        self.assertIn(SECOND_TERM_LIST_URL, opened)
        second = [record for record in records
                  if record["case_number"].startswith("第2屆")]
        self.assertEqual(len(second), 1)
        record = second[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["case_number"], "第2屆第2次定期會 市政總質詢")
        self.assertEqual(record["event_date"], "2015-10-27")
        self.assertEqual(record["proposer"], "廖裕德")
        self.assertEqual(record["authority"], "警察局胡局長木源")
        self.assertEqual(record["official_url"], REC27)
        self.assertIn("NTP second-term transcripts read: 2 of 2; "
                      "police Q&A: 1; sessions: 第2屆第8次定期會、"
                      "第2屆第2次定期會", adapter.warnings)

    def test_quoted_older_date_keeps_row_date(self):
        pages = self.second_term_pages(
            hu_transcript(question="民國103年12月10日的取締件數為何？",
                          attendance=True),
            other_row="")
        pages[agenda_url(B22)] = ("<html><body><table>"
                                  + row("107-09-25", "市政總質詢",
                                        "340136b8-027e-4868-892e-0e61176e1da7")
                                  + "</table></body></html>")
        pages[REC25] = pages.pop(REC27)
        source, adapter, _ = self.adapter(
            today=date(2026, 12, 31), second_term=True, pages=pages)
        records, _ = adapter.fetch(source, None)
        second = [record for record in records
                  if record["case_number"].startswith("第2屆")]
        self.assertEqual(len(second), 1)
        self.assertEqual(second[0]["event_date"], "2018-09-25")

    def test_non_regular_list_rows_never_opened(self):
        tmp8 = "30da60b7-08f6-4220-9b69-b003bab6078d"
        found = "183a65e1-0e57-4f74-a625-c685fae779c8"
        other = "6123f8be-5b82-4764-881b-2afe7e5e01c4"
        pages = self.base_pages()
        pages[SECOND_TERM_LIST_URL] = json.dumps([
            {"Text": "第2屆第8次臨時會", "Value": tmp8},
            {"Text": "第2屆成立大會", "Value": found},
            {"Text": "第3屆第8次定期會", "Value": other},
            {"Text": "第2屆第7次定期會", "Value": "not-a-guid"},
            {"Text": "第2屆第2次定期會", "Value": B22},
        ], ensure_ascii=False)
        pages[agenda_url(B22)] = "<html><body><table></table></body></html>"
        source, adapter, mock_response = self.adapter(
            today=date(2026, 12, 31), second_term=True, pages=pages)
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertIn(agenda_url(B22), opened)
        for book_id in (tmp8, found, other):
            self.assertNotIn(agenda_url(book_id), opened)

    def test_four_days_cover_eight_sessions(self):
        sessions = ["%08x-98cb-40a6-b012-77e1f6f20630" % i
                    for i in range(8, 0, -1)]
        items = [{"Text": "第2屆第%d次定期會" % i, "Value": book_id}
                 for i, book_id in zip(range(8, 0, -1), sessions)]
        pages = self.base_pages()
        pages[SECOND_TERM_LIST_URL] = json.dumps(items, ensure_ascii=False)
        for book_id in sessions:
            pages[agenda_url(book_id)] = "<html><body><table></table></body></html>"
        opened = []
        for day in range(4):
            source, adapter, mock_response = self.adapter(
                today=date(2026, 12, 28) + timedelta(days=day),
                second_term=True, pages=pages)
            adapter.fetch(source, None)
            opened.extend(url for url in self.page_urls(mock_response)
                          if "cBookMdslID" in url)
        self.assertEqual(
            {url for url in opened if url in
             {agenda_url(book_id) for book_id in sessions}},
            {agenda_url(book_id) for book_id in sessions})

    def test_failing_term_list_keeps_4th_term_records(self):
        pages = self.base_pages()
        source, adapter, _ = self.adapter(
            today=date(2026, 12, 31), second_term=True, pages=pages,
            failing={SECOND_TERM_LIST_URL})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 2)
        self.assertTrue(any(
            "NTP second-term list fetch failed: " + SECOND_TERM_LIST_URL
            + " (ConnectionError)" in warning
            for warning in adapter.warnings))
        self.assertIn("NTP second-term list held no regular sessions",
                      adapter.warnings)
        self.assertIn("NTP second-term transcripts read: 0 of 0; "
                      "police Q&A: 0; sessions: ", adapter.warnings)

    def test_without_second_term_no_term2_request(self):
        pages = self.base_pages()
        pages[SECOND_TERM_LIST_URL] = term2_list()
        source, adapter, mock_response = self.adapter(
            today=date(2026, 12, 31), pages=pages)
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertNotIn(SECOND_TERM_LIST_URL, opened)
        self.assertNotIn(agenda_url(B28), opened)
        self.assertFalse(any(
            "second-term" in warning for warning in adapter.warnings))

    def test_second_term_not_bool(self):
        source = record_source(copy.deepcopy(NWT))
        with self.assertRaises(ValueError):
            NtpRecordAdapter(source, session=Mock(headers={}),
                             today=date(2026, 12, 31), second_term=1)

    def test_both_terms_walked_with_both_warnings(self):
        pages = self.second_term_pages(hu_transcript())
        pages[OLDER_TERM_LIST_URL] = term3_list()
        pages[agenda_url(B38)] = "<html><body><table></table></body></html>"
        pages[agenda_url(B37)] = "<html><body><table></table></body></html>"
        source, adapter, mock_response = self.adapter(
            today=date(2026, 12, 31), older_terms=True, second_term=True,
            pages=pages)
        with patch("national.adapters.ntp_record.pdf_pages",
                   return_value=["列 席：警察局局長胡木源"]):
            adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertIn(agenda_url(B38), opened)
        self.assertIn(agenda_url(B22), opened)
        self.assertTrue(any(warning.startswith(
            "NTP older-term transcripts read:")
            for warning in adapter.warnings))
        self.assertTrue(any(warning.startswith(
            "NTP second-term transcripts read:")
            for warning in adapter.warnings))


class NationalSyncNtpRecordSecondTermTests(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location(
            "national_sync_ntp_second",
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

    def test_daily_passes_second_term_backfill_omits(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-NWT-REC", "--dry-run"])
        self.assertEqual(code, 0)
        self.assertIs(constructor.call_args.kwargs["second_term"], True)
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-NWT-REC", "--backfill", "--dry-run"])
        self.assertEqual(code, 0)
        self.assertNotIn("second_term", constructor.call_args.kwargs)


if __name__ == "__main__":
    unittest.main()
