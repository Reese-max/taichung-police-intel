"""One-step fallback to the next older Taoyuan meeting-list page."""
import copy
import json
import unittest
from datetime import date, timedelta
from unittest.mock import Mock, patch

import requests

from national.adapters.tao_qa import TaoQaAdapter, older_list_url, qa_source
from national.adapters.tao_catalog import MEETING_URL
from national.store import ROOT
from national.tao_qa import list_report_pdfs

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PREFIX = "https://www.tycc.gov.tw/upload/41/"
OLDER_PAGE_PREFIX = "https://www.tycc.gov.tw/TC/meeting.aspx?pn="

FIRST_PAGE = ("<html><body>"
    '<a href="/upload/41/2026100110000000000市政總質詢第1次.pdf">市政總質詢</a>'
    '<a href="/upload/41/2026100210000000000市政總質詢第2次.pdf">市政總質詢</a>'
    "</body></html>")

FIRST_URLS = [PREFIX + "2026100210000000000市政總質詢第2次.pdf",
              PREFIX + "2026100110000000000市政總質詢第1次.pdf"]

OLDER_PAGE = ("<html><body>" + "".join(
    f'<a href="/upload/41/202411{n:02d}10000000000市政總質詢第{n}次.pdf">'
    "市政總質詢</a>" for n in range(1, 6))
    + '<a href="/upload/41/2024110610000000000'
      "第16次會議：警察局、新聞處工作報告及說明.pdf\">工作報告</a>"
    + '<a href="/upload/41/2026100110000000000市政總質詢第1次.pdf">市政總質詢</a>'
    + "</body></html>")

NO_NEW_PAGE = ("<html><body>"
    '<a href="/upload/41/2026100110000000000市政總質詢第1次.pdf">市政總質詢</a>'
    "</body></html>")

OLDER_ITEMS = sorted(
    (item for item in list_report_pdfs(OLDER_PAGE)
     if item["url"] not in set(FIRST_URLS)),
    key=lambda item: (item["uploaded_on"] or "", item["url"]), reverse=True)

TEXT = ("第37次會議：市政總質詢（115 年 9 月 30 日）\n"
        "王議員小明問：請說明交通違規取締。\n"
        "李警察局長答：本局已加強取締並調整勤務配置供參考。\n")


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TAO"]))


def day_for_pn(pn):
    pages = TaoQaAdapter.OLDER_LIST_PAGES
    day = date(2026, 12, 1)
    while pages[day.toordinal() % len(pages)] != pn:
        day += timedelta(days=1)
    return day


def expected_window(day):
    pages = TaoQaAdapter.OLDER_LIST_PAGES
    windows = -(-len(OLDER_ITEMS) // TaoQaAdapter.OLDER_PAGE_PDFS)
    index = (day.toordinal() // len(pages)) % windows
    chosen = OLDER_ITEMS[index * TaoQaAdapter.OLDER_PAGE_PDFS:
                         (index + 1) * TaoQaAdapter.OLDER_PAGE_PDFS]
    return index, windows, chosen


class TaoQaOlderPageFallbackTests(unittest.TestCase):
    def adapter(self, pages=None, **kwargs):
        source = derived_source()
        adapter = TaoQaAdapter(source, session=Mock(headers={}), **kwargs)

        def respond(url, max_bytes=None):
            if url == MEETING_URL:
                return Mock(content=FIRST_PAGE.encode("utf-8"))
            if url.startswith(OLDER_PAGE_PREFIX):
                pn = int(url.split("pn=")[1].split("&")[0])
                served = (pages or {}).get(pn, NO_NEW_PAGE)
                if isinstance(served, Exception):
                    raise served
                return Mock(content=served.encode("utf-8"))
            return Mock(content=b"%PDF")

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    @staticmethod
    def requested(mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def test_empty_page_falls_back_to_next(self):
        day = day_for_pn(4)
        source, adapter, mock_response = self.adapter(
            pages={4: NO_NEW_PAGE, 5: OLDER_PAGE},
            older_pages=True, today=day)
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            records, _ = adapter.fetch(source, None)
        index, windows, chosen = expected_window(day)
        expected = ([MEETING_URL] + FIRST_URLS
                    + [older_list_url(4), older_list_url(5)]
                    + [item["url"] for item in chosen])
        self.assertEqual(self.requested(mock_response), expected)
        self.assertIn(
            "TAO QA older list page pn=4 listed no new police PDFs",
            adapter.warnings)
        self.assertIn(
            "TAO QA older list page pn=4 had no new police PDFs; "
            "fell back to pn=5",
            adapter.warnings)
        self.assertIn(
            f"TAO QA older list page pn=5: kept {len(chosen)} of "
            f"{len(OLDER_ITEMS)} (rotation window {index + 1} of {windows})",
            adapter.warnings)
        self.assertTrue(any(
            record["official_url"] in {item["url"] for item in OLDER_ITEMS}
            for record in records))

    def test_fallback_wraps_around_to_first_listed_page(self):
        day = day_for_pn(8)
        source, adapter, mock_response = self.adapter(
            pages={8: NO_NEW_PAGE, 3: OLDER_PAGE},
            older_pages=True, today=day)
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            adapter.fetch(source, None)
        requested = self.requested(mock_response)
        self.assertIn(older_list_url(8), requested)
        self.assertIn(older_list_url(3), requested)
        self.assertIn(
            "TAO QA older list page pn=8 had no new police PDFs; "
            "fell back to pn=3",
            adapter.warnings)

    def test_fallback_fetch_failure_keeps_first_page_records(self):
        day = day_for_pn(4)
        source, adapter, mock_response = self.adapter(
            pages={4: NO_NEW_PAGE, 5: requests.ConnectionError("boom")},
            older_pages=True, today=day)
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            records, _ = adapter.fetch(source, None)
        self.assertIn(
            "TAO QA older list page fetch failed: pn=5 (ConnectionError)",
            adapter.warnings)
        self.assertTrue(records)
        older_urls = {item["url"] for item in OLDER_ITEMS}
        self.assertFalse(any(
            url in older_urls for url in self.requested(mock_response)))

    def test_nonempty_page_never_falls_back(self):
        day = day_for_pn(3)
        source, adapter, mock_response = self.adapter(
            pages={3: OLDER_PAGE}, older_pages=True, today=day)
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            adapter.fetch(source, None)
        requested = self.requested(mock_response)
        self.assertEqual(
            [url for url in requested if "pn=" in url],
            [older_list_url(3)])
        self.assertFalse(any(
            "fell back" in warning for warning in adapter.warnings))

    def test_primary_fetch_failure_does_not_fall_back(self):
        day = day_for_pn(4)
        source, adapter, mock_response = self.adapter(
            pages={4: requests.ConnectionError("boom"), 5: OLDER_PAGE},
            older_pages=True, today=day)
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            adapter.fetch(source, None)
        self.assertIn(
            "TAO QA older list page fetch failed: pn=4 (ConnectionError)",
            adapter.warnings)
        self.assertNotIn(older_list_url(5), self.requested(mock_response))
        self.assertFalse(any(
            "fell back" in warning for warning in adapter.warnings))


if __name__ == "__main__":
    unittest.main()
