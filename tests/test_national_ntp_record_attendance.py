"""摘要紀錄 attendance proof: a BookAgenda row's 摘要紀錄 PDF lists the day's
police chief so 2023–2026-05 transcripts with 姓局長名： labels yield Q&A."""
import copy
import json
import unittest
from unittest.mock import Mock, patch

import requests

from national.ntp_record import (
    has_bureau_chief_label,
    list_record_links,
    police_chief_names,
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

G1 = "826db7db-0172-4a7d-bdc1-3666d9147960"
G2 = "cd71daff-e19c-41cb-938b-8f9bb0dc7d96"
G3 = "6298a09f-de96-4a34-9d7b-dfba03d95a5a"
G4 = "4e00abba-e787-42df-99af-26fa4b7caa88"
REC1 = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
        "?cBookAgendaID=" + G1)
PDF1 = ("https://ntpbook.ntp.gov.tw/Mam/BookAgendaAnnex/202505/"
        "921ef5f3-138d-42f6-bb07-5dd6b49f228a.pdf")
PDF2 = ("https://ntpbook.ntp.gov.tw/Mam/BookAgendaAnnex/202505/"
        "ee5df759-f43a-4a06-a8f4-d225593cd285.pdf")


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


QUESTION = "請問警察局行人穿越道的取締標準為何，如何認定要開單？"
ANSWER = "行人穿越道，是，各類的行人穿越道都依規定執法取締。"

MEETING = {"agenda_id": G1, "session_label": "第4屆第5次定期會",
           "title": "114-05-07三業務質詢摘要紀錄會議紀錄",
           "event_date": "2025-05-07", "url": REC1}


class NtpRecordSummaryLinkTests(unittest.TestCase):
    def test_summary_url_per_row(self):
        page = ("<html><body><table>"
                + row("114-05-07", "業務質詢", G1, PDF1)
                + row("114-05-08", "業務質詢", G2)
                + row("114-05-13", "業務質詢", G3,
                      "https://example.com/Mam/BookAgendaAnnex/202505/"
                      "921ef5f3-138d-42f6-bb07-5dd6b49f228a.pdf")
                + row("114-05-14", "業務質詢", G4,
                      "/Mam/BookAgendaAnnex/202505/"
                      "620a06ba-248a-45f3-9151-b19567f729e9.pdf")
                + "</table></body></html>")
        # G4's PDF link text is not 摘要紀錄.
        page = page.replace(
            "620a06ba-248a-45f3-9151-b19567f729e9.pdf\">摘要紀錄",
            "620a06ba-248a-45f3-9151-b19567f729e9.pdf\">議事錄")
        links = {link["agenda_id"]: link for link in list_record_links(page)}
        self.assertEqual(links[G1]["summary_url"], PDF1)
        self.assertIsNone(links[G2]["summary_url"])
        self.assertIsNone(links[G3]["summary_url"])
        self.assertIsNone(links[G4]["summary_url"])


class NtpRecordAttendanceProofTests(unittest.TestCase):
    def test_attendance_proves_label(self):
        text = "黃局長宗仁：本局依規定取締。"
        self.assertEqual(police_chief_names(text, "2023-05-10"), set())
        for attendance in ("警察局局長黃宗仁", "警察局 局 長 黃宗仁",
                           "警察局長黃宗仁", "警察局代理局長黃宗仁"):
            self.assertEqual(
                police_chief_names(text, "2023-05-10", attendance),
                {"黃宗仁"}, attendance)
        self.assertEqual(
            police_chief_names(text, "2023-05-10", "消防局局長黃宗仁"),
            set())

    def test_attendance_only_name_not_returned(self):
        self.assertEqual(
            police_chief_names("主席：開會。", "2023-05-10", "警察局局長黃宗仁"),
            set())

    def test_prefix_name_keeps_longer(self):
        text = "陳局長國：甲。陳局長國忠：乙。"
        self.assertEqual(
            police_chief_names(text, "2023-05-10", "警察局局長陳國忠"),
            {"陳國忠"})

    def test_has_bureau_chief_label(self):
        self.assertTrue(has_bureau_chief_label("黃局長宗仁：是。"))
        self.assertFalse(has_bureau_chief_label("林議員國春：請說明。"))


class NtpRecordAttendanceQaTests(unittest.TestCase):
    def test_qa_records_with_attendance(self):
        page = transcript_page(
            turn("主　　　席", "宣布開議。")
            + turn("林議員國春", QUESTION)
            + turn("黃局長宗仁", ANSWER))
        self.assertEqual(record_qa_records(MEETING, page), [])
        records = record_qa_records(MEETING, page, "列 席：警察局局長黃宗仁")
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["event_date"], "2025-05-07")
        self.assertEqual(record["authority"], "警察局黃局長宗仁")
        self.assertEqual(record["official_url"], REC1)


class NtpRecordAttendanceAdapterTests(unittest.TestCase):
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

    def police_transcript(self, chief="黃局長宗仁"):
        return transcript_page(
            turn("主　　　席", "宣布開議。")
            + turn("林議員國春", QUESTION)
            + turn(chief, ANSWER))

    def test_eight_4th_term_books_only(self):
        self.assertEqual(NtpRecordAdapter.MAX_BOOKS, 8)
        books = [("%08x-deb8-4e2d-8cdd-b666262d4def" % i,
                  "第4屆第%d次定期會" % i) for i in range(8, 0, -1)]
        books.append(("9e4a68d4-0b90-4e0f-9ab5-9f04b5906d2f",
                      "第3屆第8次定期會"))
        pages = {INDEX_URL: self.index_page(books)}
        for book_id, _ in books:
            pages[self.agenda_url(book_id)] = "<html><body></body></html>"
        source, adapter, mock_response = self.adapter(pages=pages)
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        for book_id, label in books[:8]:
            self.assertIn(self.agenda_url(book_id), opened, label)
        self.assertNotIn(self.agenda_url(books[8][0]), opened)

    def test_pdf_proves_2025_but_2026_needs_none(self):
        book = "f684b6c6-77ec-4ca5-9275-d40ba6a62825"
        pages = {
            INDEX_URL: self.index_page([(book, "第4屆第5次定期會")]),
            self.agenda_url(book): (
                "<html><body><table>"
                + row("114-05-07", "業務質詢", G1, PDF1)
                + row("115-09-16", "市政總質詢", G2, PDF2)
                + "</table></body></html>"),
            REC1: self.police_transcript(),
            ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
             "?cBookAgendaID=" + G2): self.police_transcript("方局長仰寧"),
        }
        source, adapter, mock_response = self.adapter(pages=pages)
        with patch("national.adapters.ntp_record.pdf_pages",
                   return_value=["列 席：警察局局長黃宗仁"]):
            records, _ = adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertEqual([url for url in opened if url.endswith(".pdf")],
                         [PDF1])
        self.assertEqual(len(records), 2)
        self.assertIn(
            "NTP attendance lists read: 1 of 1; police chief proven: 1",
            adapter.warnings)

    def test_pdf_failures_warn_and_keep_others(self):
        book = "f684b6c6-77ec-4ca5-9275-d40ba6a62825"
        rec2 = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
                "?cBookAgendaID=" + G2)
        rec3 = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
                "?cBookAgendaID=" + G3)
        pages = {
            INDEX_URL: self.index_page([(book, "第4屆第5次定期會")]),
            self.agenda_url(book): (
                "<html><body><table>"
                + row("114-05-07", "業務質詢", G1, PDF1)
                + row("114-05-08", "業務質詢", G2, PDF2)
                + row("115-09-16", "市政總質詢", G3)
                + "</table></body></html>"),
            REC1: self.police_transcript(),
            rec2: self.police_transcript(),
            rec3: self.police_transcript("方局長仰寧"),
        }
        source, adapter, _ = self.adapter(pages=pages, failing={PDF1})
        with patch("national.adapters.ntp_record.pdf_pages",
                   side_effect=ValueError("unreadable PDF")):
            records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 1)
        self.assertTrue(any(
            "NTP attendance PDF failed: " + PDF1 + " (ConnectionError)"
            in warning for warning in adapter.warnings))
        self.assertTrue(any(
            "NTP attendance PDF failed: " + PDF2 + " (ValueError)"
            in warning for warning in adapter.warnings))

    def test_pdf_date_mismatch_warns_and_drops(self):
        book = "f684b6c6-77ec-4ca5-9275-d40ba6a62825"
        pages = {
            INDEX_URL: self.index_page([(book, "第4屆第5次定期會")]),
            self.agenda_url(book): (
                "<html><body><table>"
                + row("114-05-07", "業務質詢", G1, PDF1)
                + "</table></body></html>"),
            REC1: self.police_transcript(),
        }
        source, adapter, _ = self.adapter(pages=pages)
        with patch("national.adapters.ntp_record.pdf_pages",
                   return_value=["時 間：中華民國114年5月8日",
                                 "列 席：警察局局長黃宗仁"]):
            records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertTrue(any(
            "NTP attendance PDF date mismatch: " + PDF1 in warning
            for warning in adapter.warnings))
        self.assertIn(
            "NTP attendance lists read: 1 of 1; police chief proven: 0",
            adapter.warnings)


class NtpRecordAttendanceDocTests(unittest.TestCase):
    def test_probe_section_lines(self):
        lines = (ROOT / "docs/govintel/COUNCIL_PREP_SOURCES.md").read_text(
            encoding="utf-8").splitlines()
        start = lines.index("### 新北會議紀錄文字版探測結果")
        end = next((i for i in range(start + 1, len(lines))
                    if lines[i].startswith("#")), len(lines))
        sub = lines[start + 1:end]
        exam = [line for line in sub if line.startswith("- 審查會補查：")]
        self.assertEqual(len(exam), 1)
        self.assertIn("ViewExamRecord", exam[0])
        for exam_id in ("01", "02", "03", "04", "05"):
            self.assertIn(exam_id, exam[0])
        older = [line for line in sub if line.startswith("- 較早會期接入：")]
        self.assertEqual(len(older), 1)


if __name__ == "__main__":
    unittest.main()
