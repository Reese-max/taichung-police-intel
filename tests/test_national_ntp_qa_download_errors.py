import copy
import json
import unittest
from unittest.mock import Mock, patch

import requests

from national.adapters.ntp_qa import INDEX_URL, NtpQaAdapter, qa_source
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

BOOK1_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAnnex"
             "?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02")
BOOK2_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAnnex"
             "?cBookMdslID=01afc4aa-1960-4ac7-976f-383fa0d59e1d")
X1_URL = "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/x1.pdf"
X3_URL = "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/x3.pdf"
X1_TITLE = "7月30日王議員小明個人書面質詢及答復"

INDEX_PAGE = """<html><body>
<a href="/Home/BookAgenda?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02">第4屆第8次定期會</a>
<a href="/Home/BookAgenda?cBookMdslID=01afc4aa-1960-4ac7-976f-383fa0d59e1d">第3屆第2次定期會</a>
</body></html>"""

BOOK1_PAGE = """<html><body>
<a href="/Mam/BookAnnex/202108/x1.pdf">7月30日王議員小明個人書面質詢及答復</a>
</body></html>"""

BOOK2_PAGE = """<html><body>
<a href="/Mam/BookAnnex/202108/x3.pdf">7月28日李議員大華個人書面質詢及答復</a>
</body></html>"""

TEXT = ("質詢事項：請說明詐騙案件統計。\n"
        "答復內容：今年詐騙案件較去年下降。\n"
        "承辦局（處、會）：新北市政府警察局\n")


class DownloadErrorTests(unittest.TestCase):
    def adapter(self, fail=None):
        source = qa_source(copy.deepcopy(SOURCES["N-COUNCIL-NWT"]))
        adapter = NtpQaAdapter(source, session=Mock(headers={}))
        pages = {INDEX_URL: INDEX_PAGE,
                 BOOK1_URL: BOOK1_PAGE,
                 BOOK2_URL: BOOK2_PAGE}

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if fail is not None:
                error = fail(url, output_file)
                if error is not None:
                    raise error
            if output_file is not None:
                output_file.write(b"%PDF-1")
                return Mock(content=b"")
            return Mock(content=pages[url].encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter

    def fetch(self, source, adapter):
        with patch("national.adapters.ntp_qa.pdf_pages", return_value=[TEXT]):
            return adapter.fetch(source, None)

    def test_pdf_timeout_keeps_other_pdf_records(self):
        def fail(url, output_file):
            if output_file is not None and url.endswith("x1.pdf"):
                return requests.Timeout("slow")
            return None

        source, adapter = self.adapter(fail)
        records, _ = self.fetch(source, adapter)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["official_url"], X3_URL)
        self.assertIn("NTP QA PDF download failed: " + X1_TITLE + " (Timeout)",
                      adapter.warnings)

    def test_pdf_http_error_keeps_other_pdf_records(self):
        def fail(url, output_file):
            if output_file is not None and url.endswith("x1.pdf"):
                return requests.HTTPError("404")
            return None

        source, adapter = self.adapter(fail)
        records, _ = self.fetch(source, adapter)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["official_url"], X3_URL)
        self.assertIn("NTP QA PDF download failed: " + X1_TITLE + " (HTTPError)",
                      adapter.warnings)

    def test_oversized_pdf_keeps_other_pdf_records(self):
        def fail(url, output_file):
            if output_file is not None and url.endswith("x1.pdf"):
                return ValueError("response exceeds max_bytes")
            return None

        source, adapter = self.adapter(fail)
        records, _ = self.fetch(source, adapter)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["official_url"], X3_URL)
        self.assertIn("NTP QA PDF download failed: " + X1_TITLE + " (ValueError)",
                      adapter.warnings)

    def test_runtime_error_still_propagates(self):
        def fail(url, output_file):
            if output_file is not None and url.endswith("x1.pdf"):
                return RuntimeError("request path outside adapter allowlist")
            return None

        source, adapter = self.adapter(fail)
        with self.assertRaises(RuntimeError):
            self.fetch(source, adapter)

    def test_annex_page_failure_skips_only_that_book(self):
        def fail(url, output_file):
            if url == BOOK1_URL:
                return requests.ConnectionError("reset")
            return None

        source, adapter = self.adapter(fail)
        records, _ = self.fetch(source, adapter)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["official_url"], X3_URL)
        self.assertIn("NTP QA annex page fetch failed: " + BOOK1_URL
                      + " (ConnectionError)", adapter.warnings)

    def test_index_failure_still_raises(self):
        def fail(url, output_file):
            if url == INDEX_URL:
                return requests.ConnectionError("reset")
            return None

        source, adapter = self.adapter(fail)
        with self.assertRaises(requests.ConnectionError):
            self.fetch(source, adapter)


if __name__ == "__main__":
    unittest.main()
