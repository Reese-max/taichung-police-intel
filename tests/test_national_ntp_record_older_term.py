"""3rd-term (2018-2022) plenary 質詢 transcripts: a daily run reads two
rotating term-3 regular sessions after the newest 4th-term walk."""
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

from national.ntp_annex import list_term_books
from national.adapters.ntp_record import (
    INDEX_URL,
    OLDER_TERM_LIST_URL,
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
B35 = "189e4f45-e07f-4d1f-b2a7-267893a34844"
PDF = ("https://ntpbook.ntp.gov.tw/Mam/BookAgendaAnnex/202208/"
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
    return ('<html><body><h6>第3屆第8次定期會會議紀錄</h6>'
            '<table id="table_AVRec">' + body + '</table></body></html>')


def turn(label, text):
    return ('<tr><td style="white-space: nowrap;" valign="top">' + label
            + '：</td><td data-voxel-avrecb="ParaDesc">' + text + '</td></tr>')


QUESTION = "請問警察局行人穿越道的取締標準為何，如何認定要開單？"
ANSWER = "行人穿越道，是，各類的行人穿越道都依規定執法取締。"


def police_transcript():
    return transcript_page(
        turn("主　　　席", "宣布開議。")
        + turn("林議員國春", QUESTION)
        + turn("黃局長宗仁", ANSWER))


def fire_transcript():
    return transcript_page(
        "<tr><td>出席</td><td>消防局局長黃德清</td></tr>"
        + turn("林議員國春", "消防車輛老舊更新的期程為何？")
        + turn("黃局長德清", "目前已編列預算分三年汰換完成，經費無虞。"))


def term3_list(sessions=(8, 7), extra=""):
    items = [{"Text": "第3屆第{}次定期會".format(number), "Value": book_id}
             for number, book_id in zip(sessions, (B38, B37, B35))]
    return json.dumps(items, ensure_ascii=False) + extra


class NtpTermBookListTests(unittest.TestCase):
    def test_list_term_books_real_extract(self):
        payload = json.dumps([
            {"Text": "請選擇議事錄", "Value": ""},
            {"Text": "第3屆第8次定期會(1110812－1111020)",
             "Value": "0145F45C-C787-4E74-946D-78DDBD5C0A51"},
            {"Text": "第3屆議員選舉第2、第7、第8選舉區遞補當選人宣誓就職",
             "Value": "4456ce4e-e4da-4998-aa22-cf053da908ce"},
            {"Text": "第3屆第8次臨時會(1110112－1110121)",
             "Value": "30da60b7-08f6-4220-9b69-b003bab6078d"},
            {"Text": "第３屆第５次定期會(1100415－1100730)", "Value": B35},
            {"Text": "第三屆第十次定期會", "Value": B42},
            {"Text": "第3屆第10次定期會", "Value": B41},
            {"Text": "第4屆第8次定期會(1150811－1151023)",
             "Value": "6123f8be-5b82-4764-881b-2afe7e5e01c4"},
            {"Text": "第3屆第8次定期會(1110812－1111020)",
             "Value": "0145f45c-c787-4e74-946d-78ddbd5c0a51"},
            {"Text": "第3屆成立大會(1071225－1071225)",
             "Value": "183a65e1-0e57-4f74-a625-c685fae779c8"},
            {"Text": "第3屆第6次定期會(1100930－1101217)",
             "Value": "not-a-guid"},
        ], ensure_ascii=False)
        books = list_term_books(payload, 3)
        self.assertEqual(
            [(book["book_id"], book["session"]) for book in books],
            [(B42, 10), (B41, 10), (B38, 8), (B35, 5)])
        for book in books:
            self.assertEqual(book["term"], 3)

    def test_list_term_books_term_list_and_bad_payload(self):
        payload = json.dumps([
            {"Text": "第3、4屆第2次定期會", "Value": B37},
            {"Text": "第3屆第2次定期會", "Value": B35},
        ], ensure_ascii=False)
        books = list_term_books(payload, 3)
        self.assertEqual({book["book_id"] for book in books}, {B37, B35})
        self.assertEqual(list_term_books("[]", 3), [])
        with self.assertRaises(ValueError):
            list_term_books("not json", 3)
        with self.assertRaises(ValueError):
            list_term_books(payload, "3")


class NtpRecordOlderTermAdapterTests(unittest.TestCase):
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

    def test_two_term3_sessions_police_qa(self):
        rec3 = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
                "?cBookAgendaID=ce438c80-28ef-4505-9caa-d8b811666ad4")
        pages = self.base_pages()
        pages[OLDER_TERM_LIST_URL] = term3_list()
        pages[agenda_url(B38)] = ("<html><body><table>"
                                  + row("111-08-24", "市政總質詢",
                                        "ce438c80-28ef-4505-9caa-d8b811666ad4",
                                        PDF)
                                  + "</table></body></html>")
        pages[agenda_url(B37)] = ("<html><body><table>"
                                  + row("111-04-14", "市政總質詢",
                                        "9d782890-23f7-43f6-99e8-1d1c45d42896")
                                  + "</table></body></html>")
        pages[rec3] = police_transcript()
        pages[("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
               "?cBookAgendaID=9d782890-23f7-43f6-99e8-1d1c45d42896")] = \
            fire_transcript()
        source, adapter, mock_response = self.adapter(
            today=date(2026, 12, 31), older_terms=True, pages=pages)
        with patch("national.adapters.ntp_record.pdf_pages",
                   return_value=["列 席：警察局局長黃宗仁"]):
            records, _ = adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        agenda_reads = [url for url in opened if "cBookMdslID" in url]
        self.assertEqual(agenda_reads, [
            agenda_url(B41), agenda_url(B42),
            agenda_url(B38), agenda_url(B37)])
        self.assertIn(OLDER_TERM_LIST_URL, opened)
        third = [record for record in records
                 if record["case_number"].startswith("第3屆")]
        self.assertEqual(len(third), 1)
        record = third[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["case_number"], "第3屆第8次定期會 市政總質詢")
        self.assertEqual(record["event_date"], "2022-08-24")
        self.assertEqual(record["proposer"], "林國春")
        self.assertEqual(record["authority"], "警察局黃局長宗仁")
        self.assertEqual(record["official_url"], rec3)
        self.assertTrue(any(
            warning.startswith("NTP older-term transcripts read: 2 of 2; "
                               "police Q&A: 1; sessions: 第3屆第8次定期會、"
                               "第3屆第7次定期會")
            for warning in adapter.warnings))

    def test_four_days_cover_eight_sessions(self):
        sessions = ["%08x-98cb-40a6-b012-77e1f6f20630" % i
                    for i in range(8, 0, -1)]
        items = [{"Text": "第3屆第%d次定期會" % i, "Value": book_id}
                 for i, book_id in zip(range(8, 0, -1), sessions)]
        pages = self.base_pages()
        pages[OLDER_TERM_LIST_URL] = json.dumps(items, ensure_ascii=False)
        for book_id in sessions:
            pages[agenda_url(book_id)] = "<html><body><table></table></body></html>"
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

    def test_transcript_slices_cover_all_rows(self):
        rows = ""
        urls = []
        for i in range(25):
            agenda_id = "%08x-deb8-4e2d-8cdd-b666262d4def" % (i + 1)
            urls.append("https://ntpbook.ntp.gov.tw"
                        "/Home/BookAgenda/ViewRecord?cBookAgendaID="
                        + agenda_id)
            rows += row("111-08-%02d" % (i % 28 + 1), "市政總質詢", agenda_id)
        pages = self.base_pages()
        pages[OLDER_TERM_LIST_URL] = json.dumps(
            [{"Text": "第3屆第8次定期會", "Value": B38},
             {"Text": "第3屆第7次定期會", "Value": B37}],
            ensure_ascii=False)
        pages[agenda_url(B38)] = ("<html><body><table>" + rows
                                  + "</table></body></html>")
        pages[agenda_url(B37)] = "<html><body><table></table></body></html>"
        for url in urls:
            pages[url] = fire_transcript()
        read = []
        for day in (date(2026, 12, 30), date(2026, 12, 31)):
            source, adapter, mock_response = self.adapter(
                today=day, older_terms=True, pages=pages)
            adapter.fetch(source, None)
            read.append([url for url in self.page_urls(mock_response)
                         if "ViewRecord" in url and "000000" in url])
        self.assertEqual(sorted(len(day) for day in read), [5, 20])
        self.assertEqual(set(read[0] + read[1]), set(urls))

    def test_failing_term_list_keeps_4th_term_records(self):
        pages = self.base_pages()
        source, adapter, _ = self.adapter(
            today=date(2026, 12, 31), older_terms=True, pages=pages,
            failing={OLDER_TERM_LIST_URL})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 2)
        self.assertTrue(any(
            "NTP older-term list fetch failed: " + OLDER_TERM_LIST_URL
            + " (ConnectionError)" in warning
            for warning in adapter.warnings))
        self.assertIn("NTP older-term list held no regular sessions",
                      adapter.warnings)
        self.assertIn("NTP older-term transcripts read: 0 of 0; "
                      "police Q&A: 0; sessions: ", adapter.warnings)

    def test_empty_term_list_warns(self):
        pages = self.base_pages()
        pages[OLDER_TERM_LIST_URL] = "[]"
        source, adapter, _ = self.adapter(
            today=date(2026, 12, 31), older_terms=True, pages=pages)
        adapter.fetch(source, None)
        self.assertIn("NTP older-term list held no regular sessions",
                      adapter.warnings)
        self.assertIn("NTP older-term transcripts read: 0 of 0; "
                      "police Q&A: 0; sessions: ", adapter.warnings)

    def test_without_older_terms_no_term3_request(self):
        pages = self.base_pages()
        pages[OLDER_TERM_LIST_URL] = term3_list()
        source, adapter, mock_response = self.adapter(
            today=date(2026, 12, 31), pages=pages)
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertNotIn(OLDER_TERM_LIST_URL, opened)
        self.assertNotIn(agenda_url(B38), opened)
        self.assertFalse(any(
            "older-term" in warning for warning in adapter.warnings))

    def test_older_terms_not_bool(self):
        source = record_source(copy.deepcopy(NWT))
        with self.assertRaises(ValueError):
            NtpRecordAdapter(source, session=Mock(headers={}),
                             today=date(2026, 12, 31), older_terms=1)


class NationalSyncNtpRecordOlderTermTests(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location(
            "national_sync_ntp_older",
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

    def test_daily_passes_older_terms_backfill_omits(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-NWT-REC", "--dry-run"])
        self.assertEqual(code, 0)
        self.assertIs(constructor.call_args.kwargs["older_terms"], True)
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-NWT-REC", "--backfill", "--dry-run"])
        self.assertEqual(code, 0)
        self.assertNotIn("older_terms", constructor.call_args.kwargs)


if __name__ == "__main__":
    unittest.main()
