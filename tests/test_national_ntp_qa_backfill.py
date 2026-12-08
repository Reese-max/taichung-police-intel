import copy
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.ntp_qa import (
    INDEX_URL,
    NtpQaAdapter,
    qa_source,
)
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

BOOK1_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAnnex"
             "?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02")
BOOK2_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAnnex"
             "?cBookMdslID=01afc4aa-1960-4ac7-976f-383fa0d59e1d")
X1_URL = "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/x1.pdf"
X2_URL = "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202201/x2.pdf"

INDEX_PAGE = """<html><body>
<a href="/Home/BookAgenda?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02">第4屆第8次定期會</a>
<a href="/Home/BookAgenda?cBookMdslID=01afc4aa-1960-4ac7-976f-383fa0d59e1d">第3屆第2次定期會</a>
</body></html>"""

BOOK1_PAGE = """<html><body>
<a href="/Mam/BookAnnex/202108/x1.pdf">7月30日王議員小明個人書面質詢及答復</a>
</body></html>"""

BOOK2_PAGE = """<html><body>
<a href="/Mam/BookAnnex/202201/x2.pdf">12月20日李議員大華個人書面質詢及答復</a>
</body></html>"""

TEXT = ("質詢事項：請說明詐騙案件統計。\n"
        "答復內容：今年詐騙案件較去年下降。\n"
        "承辦局（處、會）：新北市政府警察局\n")


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-NWT"]))


def downloaded_urls(mock_response):
    return [call.args[0] for call in mock_response.call_args_list
            if call.kwargs.get("output_file") is not None]


class NtpQaBackfillTests(unittest.TestCase):
    def adapter(self, backfill=False):
        source = derived_source()
        adapter = NtpQaAdapter(source, session=Mock(headers={}), backfill=backfill)
        pages = {INDEX_URL: INDEX_PAGE, BOOK1_URL: BOOK1_PAGE, BOOK2_URL: BOOK2_PAGE}

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
                return Mock(content=b"")
            return Mock(content=pages[url].encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    def test_default_mode_respects_max_pdfs(self):
        source, adapter, mock_response = self.adapter()
        with patch.object(NtpQaAdapter, "MAX_PDFS", 1), \
                patch("national.adapters.ntp_qa.pdf_pages", return_value=[TEXT]):
            adapter.fetch(source, None)
        self.assertEqual(downloaded_urls(mock_response), [X1_URL])
        self.assertTrue(any(warning.startswith("NTP QA PDF cap reached")
                            for warning in adapter.warnings))

    def test_backfill_uses_backfill_cap(self):
        source, adapter, mock_response = self.adapter(backfill=True)
        with patch.object(NtpQaAdapter, "MAX_PDFS", 1), \
                patch("national.adapters.ntp_qa.pdf_pages", return_value=[TEXT]):
            adapter.fetch(source, None)
        self.assertEqual(downloaded_urls(mock_response), [X1_URL, X2_URL])
        self.assertFalse(any(warning.startswith("NTP QA PDF cap reached")
                             for warning in adapter.warnings))

    def test_backfill_cap_applies(self):
        source, adapter, mock_response = self.adapter(backfill=True)
        with patch.object(NtpQaAdapter, "MAX_PDFS", 1), \
                patch.object(NtpQaAdapter, "BACKFILL_MAX_PDFS", 1), \
                patch("national.adapters.ntp_qa.pdf_pages", return_value=[TEXT]):
            adapter.fetch(source, None)
        self.assertEqual(downloaded_urls(mock_response), [X1_URL])
        self.assertTrue(any(warning.startswith("NTP QA PDF cap reached")
                            for warning in adapter.warnings))

    def test_backfill_must_be_bool(self):
        with self.assertRaises(ValueError):
            NtpQaAdapter(derived_source(), session=Mock(headers={}), backfill="yes")
        self.assertEqual(NtpQaAdapter.BACKFILL_MAX_PDFS, 200)


if __name__ == "__main__":
    unittest.main()
