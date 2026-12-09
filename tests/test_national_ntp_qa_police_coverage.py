import copy
import json
import unittest
from unittest.mock import Mock, patch

import requests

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

POLICE_TEXT = (
    "質詢事項：請說明治安。\n"
    "答復內容：已加強巡邏。\n"
    "承辦局（處、會）：新北市政府警察局\n")

OTHER_TEXT = (
    "質詢事項：請說明淹水。\n"
    "答復內容：已加強抽水。\n"
    "承辦局（處、會）：新北市政府水利局\n")


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-NWT"]))


class NtpQaPoliceCoverageTests(unittest.TestCase):
    def adapter(self, fail_downloads=False):
        source = derived_source()
        adapter = NtpQaAdapter(source, session=Mock(headers={}))
        pages = {INDEX_URL: INDEX_PAGE, BOOK1_URL: BOOK1_PAGE,
                 BOOK2_URL: BOOK2_PAGE}

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                if fail_downloads:
                    raise requests.ConnectionError()
                output_file.write(b"%PDF-1")
                response = Mock(content=b"")
            else:
                response = Mock(content=pages[url].encode("utf-8"))
            return response

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter

    def test_counts_pdfs_with_police_replies(self):
        source, adapter = self.adapter()
        with patch("national.adapters.ntp_qa.pdf_pages",
                   side_effect=[[POLICE_TEXT], [OTHER_TEXT]]):
            records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 1)
        self.assertIn(
            "NTP QA police replies in 1 of 2 PDFs read; records: 1",
            adapter.warnings)

    def test_zero_police_still_logs_coverage(self):
        source, adapter = self.adapter()
        with patch("national.adapters.ntp_qa.pdf_pages",
                   return_value=[OTHER_TEXT]):
            records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertIn(
            "NTP QA police replies in 0 of 2 PDFs read; records: 0",
            adapter.warnings)
        self.assertTrue(any(
            warning.startswith("NTP QA found no police replies")
            for warning in adapter.warnings))

    def test_no_pdf_read_means_no_coverage_warning(self):
        source, adapter = self.adapter(fail_downloads=True)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertFalse(any(
            warning.startswith("NTP QA police replies in")
            for warning in adapter.warnings))


if __name__ == "__main__":
    unittest.main()
