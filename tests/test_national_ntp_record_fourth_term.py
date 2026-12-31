"""4th-term (2022-2026) fallback: once the ntpbook index's newest term
moves past the 4th — or lists no regular session at all — two rotating
4th-term regular sessions per run are read from the term's own list."""
import copy
import json
import unittest
from datetime import date, timedelta
from unittest.mock import Mock, patch

import requests

from national.adapters.ntp_record import (
    FOURTH_TERM_LIST_URL,
    INDEX_URL,
    OLDER_TERM_LIST_URL,
    NtpRecordAdapter,
    record_source,
)
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
NWT = SOURCES["N-COUNCIL-NWT"]

B51 = "51e5b5c5-59a6-4947-9f15-1bf5a9327951"
B5F = "50e0b0c0-59a6-4947-9f15-1bf5a9327950"
B48 = "48e8b8c8-59a6-4947-9f15-1bf5a9327948"
B47 = "47e7b7c7-59a6-4947-9f15-1bf5a9327947"
REC48_ID = "48ec4848-deb8-4e2d-8cdd-b666262d4848"
REC51_ID = "51ec5151-deb8-4e2d-8cdd-b666262d5151"
REC48 = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
         "?cBookAgendaID=" + REC48_ID)
REC51 = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
         "?cBookAgendaID=" + REC51_ID)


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


def transcript_page(body, heading="第4屆第8次定期會會議紀錄"):
    return ('<html><body><h6>' + heading + '</h6>'
            '<table id="table_AVRec">' + body + '</table></body></html>')


def turn(label, text):
    return ('<tr><td style="white-space: nowrap;" valign="top">' + label
            + '：</td><td data-voxel-avrecb="ParaDesc">' + text + '</td></tr>')


QUESTION = "請問警察局行人穿越道的取締標準為何，如何認定要開單？"
ANSWER = "行人穿越道，是，各類的行人穿越道都依規定執法取締。"


def police_transcript(heading="第4屆第8次定期會會議紀錄"):
    return transcript_page(
        "<tr><td>出席</td><td>警察局局長方仰寧</td></tr>"
        + turn("林議員國春", QUESTION)
        + turn("方局長仰寧", ANSWER), heading)


def term4_list(sessions=(8, 7), book_ids=(B48, B47)):
    items = [{"Text": "第4屆第{}次定期會".format(number), "Value": book_id}
             for number, book_id in zip(sessions, book_ids)]
    return json.dumps(items, ensure_ascii=False)


class NtpRecordFourthTermAdapterTests(unittest.TestCase):
    def adapter(self, today=None, older_terms=False, pages=None,
                failing=None):
        source = record_source(copy.deepcopy(NWT))
        adapter = NtpRecordAdapter(source, session=Mock(headers={}),
                                   today=today, older_terms=older_terms)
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

    def fourth_pages(self, index_books):
        """The index plus the 4th-term list payload (第4屆第8次 and 第7次),
        B48 carrying one police 質詢 transcript, B47 an empty agenda."""
        pages = {
            INDEX_URL: index_page(index_books),
            FOURTH_TERM_LIST_URL: term4_list(),
            OLDER_TERM_LIST_URL: "[]",
            agenda_url(B48): ("<html><body><table>"
                              + row("113-05-20", "市政總質詢", REC48_ID)
                              + "</table></body></html>"),
            agenda_url(B47): "<html><body><table></table></body></html>",
            REC48: police_transcript(),
        }
        return pages

    def test_empty_index_reads_fourth_term_list(self):
        pages = self.fourth_pages([(B5F, "第5屆成立大會")])
        source, adapter, mock_response = self.adapter(
            today=date(2026, 12, 31), older_terms=True, pages=pages)
        records, _ = adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertIn(FOURTH_TERM_LIST_URL, opened)
        self.assertIn(agenda_url(B48), opened)
        self.assertIn(agenda_url(B47), opened)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertTrue(
            record["case_number"].startswith("第4屆第8次定期會"))
        self.assertEqual(record["event_date"], "2024-05-20")
        self.assertEqual(record["proposer"], "林國春")
        self.assertEqual(record["official_url"], REC48)
        self.assertIn(
            "NTP index listed no regular sessions; read the 4th term "
            "from its own list", adapter.warnings)
        self.assertTrue(any(warning.startswith(
            "NTP fourth-term transcripts read:")
            for warning in adapter.warnings))

    def test_index_5th_term_still_reads_fourth(self):
        pages = self.fourth_pages([(B51, "第5屆第1次定期會")])
        pages[agenda_url(B51)] = ("<html><body><table>"
                                  + row("115-12-28", "市政總質詢", REC51_ID)
                                  + "</table></body></html>")
        pages[REC51] = police_transcript("第5屆第1次定期會會議紀錄")
        source, adapter, _ = self.adapter(
            today=date(2026, 12, 31), older_terms=True, pages=pages)
        records, _ = adapter.fetch(source, None)
        self.assertTrue(any(
            record["case_number"].startswith("第5屆第1次定期會")
            for record in records))
        self.assertTrue(any(
            record["case_number"].startswith("第4屆第8次定期會")
            for record in records))

    def test_4th_term_index_never_requests_list(self):
        pages = self.fourth_pages([(B48, "第4屆第8次定期會"),
                                   (B47, "第4屆第7次定期會")])
        source, adapter, mock_response = self.adapter(
            today=date(2026, 12, 31), older_terms=True, pages=pages)
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertNotIn(FOURTH_TERM_LIST_URL, opened)
        self.assertFalse(any(
            "fourth-term" in warning for warning in adapter.warnings))

    def test_mixed_index_no_list_no_double_read(self):
        pages = self.fourth_pages([(B51, "第5屆第1次定期會"),
                                   (B48, "第4屆第8次定期會")])
        pages[agenda_url(B51)] = ("<html><body><table>"
                                  + row("115-12-28", "市政總質詢", REC51_ID)
                                  + "</table></body></html>")
        pages[REC51] = police_transcript("第5屆第1次定期會會議紀錄")
        source, adapter, mock_response = self.adapter(
            today=date(2026, 12, 31), older_terms=True, pages=pages)
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertNotIn(FOURTH_TERM_LIST_URL, opened)
        transcripts = [url for url in opened if "ViewRecord" in url]
        self.assertEqual(len(transcripts), len(set(transcripts)))

    def test_four_days_cover_eight_listed_sessions(self):
        sessions = ["%08x-98cb-40a6-b012-77e1f6f20630" % i
                    for i in range(8, 0, -1)]
        items = [{"Text": "第4屆第%d次定期會" % i, "Value": book_id}
                 for i, book_id in zip(range(8, 0, -1), sessions)]
        pages = {
            INDEX_URL: index_page([]),
            FOURTH_TERM_LIST_URL: json.dumps(items, ensure_ascii=False),
            OLDER_TERM_LIST_URL: "[]",
        }
        for book_id in sessions:
            pages[agenda_url(book_id)] = (
                "<html><body><table></table></body></html>")
        opened = []
        for day in range(4):
            source, adapter, mock_response = self.adapter(
                today=date(2026, 12, 28) + timedelta(days=day),
                older_terms=True, pages=pages)
            adapter.fetch(source, None)
            opened.extend(url for url in self.page_urls(mock_response)
                          if "cBookMdslID" in url)
        self.assertEqual(
            {url for url in opened if url in
             {agenda_url(book_id) for book_id in sessions}},
            {agenda_url(book_id) for book_id in sessions})

    def test_failing_list_keeps_5th_term_record(self):
        pages = self.fourth_pages([(B51, "第5屆第1次定期會")])
        pages[agenda_url(B51)] = ("<html><body><table>"
                                  + row("115-12-28", "市政總質詢", REC51_ID)
                                  + "</table></body></html>")
        pages[REC51] = police_transcript("第5屆第1次定期會會議紀錄")
        source, adapter, _ = self.adapter(
            today=date(2026, 12, 31), older_terms=True, pages=pages,
            failing={FOURTH_TERM_LIST_URL})
        records, _ = adapter.fetch(source, None)
        self.assertTrue(any(
            record["case_number"].startswith("第5屆第1次定期會")
            for record in records))
        self.assertTrue(any(
            "NTP fourth-term list fetch failed: " in warning
            for warning in adapter.warnings))

    def test_without_older_terms_no_list_request(self):
        pages = {
            INDEX_URL: index_page([]),
            FOURTH_TERM_LIST_URL: term4_list(),
        }
        source, adapter, mock_response = self.adapter(
            today=date(2026, 12, 31), pages=pages)
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertNotIn(FOURTH_TERM_LIST_URL, opened)


if __name__ == "__main__":
    unittest.main()
