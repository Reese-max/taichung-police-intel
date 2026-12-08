import copy
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.ntp_qa import (
    INDEX_URL,
    QA_SOURCE_ID,
    NtpQaAdapter,
    qa_source,
)
from national.loader import normalize
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

BOOK1_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAnnex"
             "?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02")
BOOK2_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAnnex"
             "?cBookMdslID=01afc4aa-1960-4ac7-976f-383fa0d59e1d")
X1_URL = "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/x1.pdf"

INDEX_PAGE = """<html><body>
<a href="/Home/BookAgenda?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02">第4屆第8次定期會</a>
<a href="/Home/BookAgenda?cBookMdslID=01afc4aa-1960-4ac7-976f-383fa0d59e1d">第3屆第2次定期會</a>
</body></html>"""

BOOK1_PAGE = """<html><body>
<a href="/Mam/BookAnnex/202610/a.pdf">市政總質詢順序表</a>
<a href="/Mam/BookAnnex/202108/x1.pdf">7月30日王議員小明個人書面質詢及答復</a>
</body></html>"""

BOOK2_PAGE = """<html><body>
<a href="/Mam/BookAnnex/202108/x1.pdf">7月30日王議員小明個人書面質詢及答復</a>
<a href="/Mam/BookAnnex/202201/x2.pdf">12月20日李議員大華書面質詢</a>
</body></html>"""

EMPTY_INDEX = "<html><body><a href=\"/Home/Home/Other\">無議事錄</a></body></html>"

TEXT = ("質詢事項：請說明詐騙案件統計。\n"
        "答復內容：今年詐騙案件較去年下降。\n"
        "承辦局（處、會）：新北市政府警察局\n")


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-NWT"]))


class QaSourceTests(unittest.TestCase):
    def test_derives_registry_row(self):
        row = SOURCES["N-COUNCIL-NWT"]
        before = copy.deepcopy(row)
        source = qa_source(row)
        self.assertEqual(source["national_source_id"], "N-COUNCIL-NWT-QA")
        self.assertEqual(source["endpoints"], [INDEX_URL])
        self.assertEqual(source["allowed_hosts"], ["https://ntpbook.ntp.gov.tw"])
        self.assertEqual(source["scope"],
                         {"jurisdiction": "新北市", "refresh_days": 7})
        self.assertIn("proposer", source["public_fields"])
        self.assertIn("outcome", source["public_fields"])
        self.assertEqual(row, before)

    def test_rejects_other_rows(self):
        with self.assertRaises(ValueError):
            qa_source(SOURCES["N-COUNCIL-TXG"])
        with self.assertRaises(ValueError):
            qa_source(None)


class NtpQaAdapterTests(unittest.TestCase):
    def adapter(self, index=INDEX_PAGE):
        source = derived_source()
        adapter = NtpQaAdapter(source, session=Mock(headers={}))
        pages = {INDEX_URL: index, BOOK1_URL: BOOK1_PAGE, BOOK2_URL: BOOK2_PAGE}
        responses = []

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
                response = Mock(content=b"")
            else:
                response = Mock(content=pages[url].encode("utf-8"))
            responses.append(response)
            return response

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response, responses

    def test_fetch_emits_council_qa_record(self):
        source, adapter, mock_response, responses = self.adapter()
        with patch("national.adapters.ntp_qa.pdf_pages", return_value=[TEXT]):
            records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 1)
        urls = [call.args[0] for call in mock_response.call_args_list]
        self.assertEqual(urls, [INDEX_URL, BOOK1_URL, BOOK2_URL, X1_URL])
        self.assertIsNotNone(
            mock_response.call_args_list[3].kwargs.get("output_file"))
        record = records[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertTrue(record["external_id"].startswith("ntp-dq:"))
        self.assertEqual(record["event_date"], "2021-07-30")
        self.assertEqual(record["proposer"], "王小明")
        self.assertEqual(record["official_url"], X1_URL)
        self.assertEqual(normalize(source, record)["source_id"], QA_SOURCE_ID)
        for response in responses:
            response.close.assert_called_once_with()

    def test_pdf_cap_stops_book_fetches(self):
        source, adapter, mock_response, _ = self.adapter()
        with patch.object(NtpQaAdapter, "MAX_PDFS", 1), \
                patch("national.adapters.ntp_qa.pdf_pages", return_value=[TEXT]):
            adapter.fetch(source, None)
        urls = [call.args[0] for call in mock_response.call_args_list]
        self.assertEqual(urls, [INDEX_URL, BOOK1_URL, X1_URL])
        self.assertTrue(any(warning.startswith("NTP QA PDF cap reached")
                            for warning in adapter.warnings))

    def test_unreadable_pdf_warns_and_returns_no_records(self):
        source, adapter, mock_response, _ = self.adapter()
        with patch("national.adapters.ntp_qa.pdf_pages",
                   side_effect=ValueError("unreadable PDF")):
            records, cursor = adapter.fetch(source, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertTrue(any("could not read PDF text" in warning
                            for warning in adapter.warnings))

    def test_empty_index_warns_and_returns_no_records(self):
        source, adapter, mock_response, _ = self.adapter(index=EMPTY_INDEX)
        records, cursor = adapter.fetch(source, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertTrue(adapter.warnings)
        mock_response.assert_called_once()

    def test_resume_cursor_is_rejected(self):
        source, adapter, _, _ = self.adapter()
        with self.assertRaises(ValueError):
            adapter.fetch(source, "x")


if __name__ == "__main__":
    unittest.main()
