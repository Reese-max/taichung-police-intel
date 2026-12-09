import copy
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch

import requests

from national.adapters.tao_qa import TaoQaAdapter, older_list_url, qa_source
from national.adapters.tao_catalog import MEETING_URL
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PREFIX = "https://www.tycc.gov.tw/upload/41/"

REPORT_URL = PREFIX + "20261005100000000警察局工作報告.pdf"
GI1_URL = PREFIX + "20261001100000000市政總質詢第1次.pdf"
GI2_URL = PREFIX + "20261002100000000市政總質詢第2次.pdf"
OLDER_PDF_URL = PREFIX + "20250301100000000市政總質詢第9次.pdf"

FIRST_PAGE = ("<html><body>"
    '<a href="/upload/41/20261005100000000警察局工作報告.pdf">警察局工作報告</a>'
    '<a href="/upload/41/20261001100000000市政總質詢第1次.pdf">市政總質詢</a>'
    '<a href="/upload/41/20261002100000000市政總質詢第2次.pdf">市政總質詢</a>'
    "</body></html>")

OLDER_PAGE = ("<html><body>"
    '<a href="/upload/41/20250301100000000市政總質詢第9次.pdf">市政總質詢</a>'
    "</body></html>")

TEXT = ("第37次會議：市政總質詢（115 年 9 月 30 日）\n"
        "王議員小明問：請說明交通違規取締。\n"
        "李警察局長答：本局已加強取締並調整勤務配置供參考。\n")

TODAY = date(2026, 12, 9)
FIRST_URLS = {REPORT_URL, GI1_URL, GI2_URL}


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TAO"]))


def expected_pn():
    pages = TaoQaAdapter.OLDER_LIST_PAGES
    return pages[TODAY.toordinal() % len(pages)]


class TaoQaDownloadErrorTests(unittest.TestCase):
    def adapter(self, fail=None, older_pages=False):
        source = derived_source()
        adapter = TaoQaAdapter(source, session=Mock(headers={}),
                               today=TODAY, older_pages=older_pages)

        def respond(url, max_bytes=None, **kwargs):
            if fail is not None:
                error = fail(url)
                if error is not None:
                    raise error
            if url == MEETING_URL:
                return Mock(content=FIRST_PAGE.encode("utf-8"))
            if url == older_list_url(expected_pn()):
                return Mock(content=OLDER_PAGE.encode("utf-8"))
            return Mock(content=b"%PDF")

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter

    def fetch(self, source, adapter):
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            return adapter.fetch(source, None)

    @staticmethod
    def urls(records):
        return {record["official_url"] for record in records}

    def test_interpellation_pdf_timeout_keeps_other_records(self):
        def fail(url):
            if url == GI1_URL:
                return requests.Timeout("slow")
            return None

        source, adapter = self.adapter(fail)
        records, _ = self.fetch(source, adapter)
        self.assertEqual(self.urls(records), {REPORT_URL, GI2_URL})
        self.assertIn("TAO QA PDF download failed: 市政總質詢第1次 (Timeout)",
                      adapter.warnings)

    def test_report_pdf_http_error_keeps_other_records(self):
        def fail(url):
            if url == REPORT_URL:
                return requests.HTTPError("404")
            return None

        source, adapter = self.adapter(fail)
        records, _ = self.fetch(source, adapter)
        self.assertEqual(self.urls(records), {GI1_URL, GI2_URL})
        self.assertIn("TAO QA PDF download failed: 警察局工作報告 (HTTPError)",
                      adapter.warnings)

    def test_oversized_pdf_keeps_other_records(self):
        def fail(url):
            if url == GI2_URL:
                return ValueError("response exceeds max_bytes")
            return None

        source, adapter = self.adapter(fail)
        records, _ = self.fetch(source, adapter)
        self.assertEqual(self.urls(records), {REPORT_URL, GI1_URL})
        self.assertIn("TAO QA PDF download failed: 市政總質詢第2次 (ValueError)",
                      adapter.warnings)

    def test_runtime_error_still_propagates(self):
        def fail(url):
            if url == GI2_URL:
                return RuntimeError("request path outside adapter allowlist")
            return None

        source, adapter = self.adapter(fail)
        with self.assertRaises(RuntimeError):
            self.fetch(source, adapter)

    def test_first_page_failure_still_raises(self):
        def fail(url):
            if url == MEETING_URL:
                return requests.ConnectionError("reset")
            return None

        source, adapter = self.adapter(fail)
        with self.assertRaises(requests.ConnectionError):
            self.fetch(source, adapter)

    def test_older_list_page_failure_keeps_first_page_records(self):
        pn = expected_pn()

        def fail(url):
            if url == older_list_url(pn):
                return requests.ConnectionError("reset")
            return None

        source, adapter = self.adapter(fail, older_pages=True)
        records, _ = self.fetch(source, adapter)
        self.assertEqual(self.urls(records), FIRST_URLS)
        self.assertIn(
            f"TAO QA older list page fetch failed: pn={pn} (ConnectionError)",
            adapter.warnings)

    def test_older_page_pdf_failure_keeps_first_page_records(self):
        def fail(url):
            if url == OLDER_PDF_URL:
                return requests.Timeout("slow")
            return None

        source, adapter = self.adapter(fail, older_pages=True)
        records, _ = self.fetch(source, adapter)
        self.assertEqual(self.urls(records), FIRST_URLS)
        self.assertIn("TAO QA PDF download failed: 市政總質詢第9次 (Timeout)",
                      adapter.warnings)


if __name__ == "__main__":
    unittest.main()
