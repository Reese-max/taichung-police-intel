import copy
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.tao_qa import QA_SOURCE_ID, TaoQaAdapter, pdf_text, qa_source
from national.adapters.tao_catalog import MEETING_URL, PREVIOUS_TERM_URL
from national.loader import normalize
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PAGE = """<html><body>
<a href="/upload/41/2026092314112461917第20次會議：警察局工作報告及說明.pdf">警察局工作報告</a>
<a href="/upload/41/20260601093000000第10次會議：警察局工作報告及說明.pdf">警察局工作報告</a>
<a href="/upload/41/20260601093000000市政總質詢第3次.pdf">市政總質詢</a>
</body></html>"""

EMPTY_PAGE = "<html><body><a href=\"/TC/other.aspx\">無 PDF</a></body></html>"

TEXT = ("(二十)警察局（115 年 9 月 3 日）\n"
        "陳議員雅倫問：請說明詐騙案件統計。\n"
        "廖警察局長答：今年詐騙案件較去年同期下降約兩成。\n")

PDF_NEW = ("https://www.tycc.gov.tw/upload/41/"
           "2026092314112461917第20次會議：警察局工作報告及說明.pdf")
PDF_OLD = ("https://www.tycc.gov.tw/upload/41/"
           "20260601093000000第10次會議：警察局工作報告及說明.pdf")
PDF_GI = ("https://www.tycc.gov.tw/upload/41/"
          "20260601093000000市政總質詢第3次.pdf")


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TAO"]))


class QaSourceTests(unittest.TestCase):
    def test_derives_registry_row(self):
        row = SOURCES["N-COUNCIL-TAO"]
        before = copy.deepcopy(row)
        source = qa_source(row)
        self.assertEqual(source["national_source_id"], "N-COUNCIL-TAO-QA")
        self.assertEqual(source["endpoints"],
                         ["https://www.tycc.gov.tw/TC/meeting.aspx?mid=41"])
        self.assertEqual(source["robots"]["status"], "NO_ROBOTS_RESOURCE")
        self.assertEqual(source["robots"]["absent_when_redirect_to"],
                         "https://www.tycc.gov.tw/TC/404.html")
        self.assertEqual(source["scope"], {"jurisdiction": "桃園市", "refresh_days": 1})
        self.assertIsNone(source["known_bill_count"])
        self.assertIsNone(source["capacity_estimate_mb"])
        self.assertEqual(row, before)

    def test_rejects_other_rows(self):
        with self.assertRaises(ValueError):
            qa_source(SOURCES["N-COUNCIL-TXG"])
        with self.assertRaises(ValueError):
            qa_source(None)


class TaoQaAdapterTests(unittest.TestCase):
    def adapter(self, page=PAGE):
        source = derived_source()
        adapter = TaoQaAdapter(source, session=Mock(headers={}))
        responses = [Mock(content=page.encode("utf-8")),
                     Mock(content=b"%PDF-1"), Mock(content=b"%PDF-2"),
                     Mock(content=b"%PDF-3")]
        patcher = patch.object(adapter, "response", side_effect=responses)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response, responses

    def test_fetch_emits_council_qa_records(self):
        source, adapter, mock_response, responses = self.adapter()
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 3)
        for record in records:
            self.assertEqual(record["kind"], "council_qa")
            self.assertEqual(record["event_date"], "2026-09-03")
            self.assertEqual(record["proposer"], "陳雅倫")
            self.assertEqual(normalize(source, record)["source_id"],
                             "N-COUNCIL-TAO-QA")
        for record in records[:2]:
            self.assertTrue(record["external_id"].startswith("tao-qa:"))
        self.assertTrue(records[2]["external_id"].startswith("tao-gi-qa:"))
        self.assertEqual(records[2]["case_number"], "第3屆第8次定期會 市政總質詢")
        self.assertEqual(mock_response.call_count, 4)
        urls = [call.args[0] for call in mock_response.call_args_list]
        self.assertEqual(urls, [MEETING_URL, PDF_NEW, PDF_OLD, PDF_GI])
        for response in responses:
            response.close.assert_called_once_with()

    def test_report_cap_rotates_older_report(self):
        source, adapter, mock_response, responses = self.adapter()
        with patch.object(TaoQaAdapter, "MAX_REPORTS", 1), \
                patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 3)
        urls = [call.args[0] for call in mock_response.call_args_list]
        self.assertEqual(urls, [MEETING_URL, PDF_NEW, PDF_OLD, PDF_GI])
        self.assertFalse(any(warning.startswith("TAO QA report cap reached")
                             for warning in adapter.warnings))

    def test_unreadable_pdf_warns_and_returns_no_records(self):
        source, adapter, mock_response, responses = self.adapter()
        with patch("national.adapters.tao_qa.pdf_text",
                   side_effect=ValueError("unreadable PDF")):
            records, cursor = adapter.fetch(source, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertTrue(any("could not read PDF text" in warning
                            for warning in adapter.warnings))

    def test_new_term_without_pdfs_reads_previous_term(self):
        source, adapter, mock_response, responses = self.adapter()
        mock_response.side_effect = [Mock(content="目前並無相關資料!!".encode("utf-8")), *responses]
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 3)
        urls = [call.args[0] for call in mock_response.call_args_list]
        self.assertEqual(urls, [MEETING_URL, PREVIOUS_TERM_URL, PDF_NEW, PDF_OLD, PDF_GI])

    def test_page_without_police_pdfs_warns(self):
        source, adapter, _, _ = self.adapter(page=EMPTY_PAGE)
        records, cursor = adapter.fetch(source, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertTrue(adapter.warnings)

    def test_resume_cursor_is_rejected(self):
        source, adapter, _, _ = self.adapter()
        with self.assertRaises(ValueError):
            adapter.fetch(source, "2026-01-01")


class PdfTextTests(unittest.TestCase):
    def test_rejects_non_bytes(self):
        with self.assertRaises(ValueError):
            pdf_text("text")

    def test_rejects_unreadable_pdf(self):
        with self.assertRaises(ValueError):
            pdf_text(b"not a pdf")


if __name__ == "__main__":
    unittest.main()
