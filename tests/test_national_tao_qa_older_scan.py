"""Full scan of the Taoyuan meeting list's older pages (pn=1 and up)."""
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
FIRST_URL_SET = set(FIRST_URLS)

NO_LINKS_PAGE = "<html><body><p>目前並無相關資料</p></body>"

POLICE_P2 = PREFIX + "2025120110000000000警察局工作報告.pdf"
GI_P9 = [PREFIX + f"202411{n:02d}10000000000市政總質詢第{n}次.pdf"
         for n in range(1, 10)]
REPORT_P9 = PREFIX + "2024111010000000000警察局工作報告.pdf"


def page_of(*hrefs):
    return ("<html><body>" + "".join(
        f'<a href="{href}">link</a>' for href in hrefs) + "</body></html>")


# pn=2 holds one police PDF, pn=3..8 only non-police minutes PDFs, pn=9
# nine 2024-11 市政總質詢 PDFs plus one police report, pn=10 one more
# minutes PDF and pn=11 a page without links.
SCAN_PAGES = {
    1: FIRST_PAGE,
    2: page_of("/upload/41/2025120110000000000警察局工作報告.pdf"),
    **{pn: page_of(f"/upload/41/202601{pn:02d}10000000000會議紀錄.pdf")
       for pn in range(3, 9)},
    9: page_of(
        *[f"/upload/41/202411{n:02d}10000000000市政總質詢第{n}次.pdf"
          for n in range(1, 10)],
        "/upload/41/2024111010000000000警察局工作報告.pdf"),
    10: page_of("/upload/41/2026101010000000000會議紀錄.pdf"),
    11: NO_LINKS_PAGE,
}

OLDER_ITEMS = sorted(
    (item for page in SCAN_PAGES.values()
     for item in list_report_pdfs(page)
     if item["url"] not in FIRST_URL_SET),
    key=lambda item: (item["uploaded_on"] or "", item["url"]),
    reverse=True)

TEXT = ("第37次會議：市政總質詢（115 年 9 月 30 日）\n"
        "王議員小明問：請說明交通違規取締。\n"
        "李警察局長答：本局已加強取締並調整勤務配置供參考。\n")

START_DAY = date(2026, 12, 9)


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TAO"]))


def window(day, items):
    windows = -(-len(items) // TaoQaAdapter.OLDER_PDFS_PER_RUN)
    index = day.toordinal() % windows
    return (index, windows,
            items[index * TaoQaAdapter.OLDER_PDFS_PER_RUN:
                  (index + 1) * TaoQaAdapter.OLDER_PDFS_PER_RUN])


class TaoQaOlderScanTests(unittest.TestCase):
    def adapter(self, pages=None, **kwargs):
        source = derived_source()
        adapter = TaoQaAdapter(source, session=Mock(headers={}), **kwargs)

        def respond(url, max_bytes=None):
            if url == MEETING_URL:
                return Mock(content=FIRST_PAGE.encode("utf-8"))
            if url.startswith(OLDER_PAGE_PREFIX):
                pn = int(url.split("pn=")[1].split("&")[0])
                served = (pages or {}).get(pn, NO_LINKS_PAGE)
                if isinstance(served, Exception):
                    raise served
                return Mock(content=served.encode("utf-8"))
            return Mock(content=b"%PDF")

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    def fetch(self, source, adapter):
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            return adapter.fetch(source, None)

    @staticmethod
    def requested(mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    @staticmethod
    def list_pages(mock_response):
        return [call.args[0] for call in mock_response.call_args_list
                if call.args[0].startswith(OLDER_PAGE_PREFIX)]

    def test_every_page_read_once_and_rotation_covers_all(self):
        self.assertEqual(len(OLDER_ITEMS), 11)
        windows = -(-len(OLDER_ITEMS) //
                    TaoQaAdapter.OLDER_PDFS_PER_RUN)
        downloaded = set()
        for offset in range(windows):
            day = START_DAY + timedelta(days=offset)
            source, adapter, mock_response = self.adapter(
                pages=SCAN_PAGES, older_pages=True, today=day)
            records, _ = self.fetch(source, adapter)
            index, _, chosen = window(day, OLDER_ITEMS)
            self.assertLessEqual(
                len(chosen), TaoQaAdapter.OLDER_PDFS_PER_RUN)
            self.assertEqual(
                self.requested(mock_response),
                [MEETING_URL] + FIRST_URLS
                + [older_list_url(pn) for pn in range(1, 12)]
                + [item["url"] for item in chosen])
            self.assertNotIn(older_list_url(12),
                             self.requested(mock_response))
            self.assertIn(
                f"TAO QA older PDFs: kept {len(chosen)} of "
                f"{len(OLDER_ITEMS)} from 11 list pages "
                f"(rotation window {index + 1} of {windows})",
                adapter.warnings)
            chosen_urls = {item["url"] for item in chosen}
            record_urls = {record["official_url"] for record in records}
            self.assertTrue(chosen_urls & record_urls)
            downloaded |= chosen_urls
        self.assertEqual(downloaded,
                         {item["url"] for item in OLDER_ITEMS})

    def test_pn9_pdf_records_are_returned(self):
        source, adapter, mock_response = self.adapter(
            pages=SCAN_PAGES, older_pages=True, today=START_DAY)
        records, _ = self.fetch(source, adapter)
        index, windows, chosen = window(START_DAY, OLDER_ITEMS)
        self.assertIn(
            f"TAO QA older PDFs: kept {len(chosen)} of 11 from 11 "
            f"list pages (rotation window {index + 1} of {windows})",
            adapter.warnings)
        record_urls = {record["official_url"] for record in records}
        self.assertTrue(
            any(url in record_urls
                for url in GI_P9 + [REPORT_P9, POLICE_P2]))

    def test_repeated_last_page_ends_scan(self):
        last = page_of(
            "/upload/41/2024090110000000000市政總質詢第9次.pdf")
        pages = {
            1: FIRST_PAGE,
            2: page_of("/upload/41/2025110110000000000會議紀錄.pdf"),
            3: last,
        }
        pages.update({pn: last for pn in range(4, 21)})
        source, adapter, mock_response = self.adapter(
            pages=pages, older_pages=True, today=START_DAY)
        self.fetch(source, adapter)
        self.assertEqual(
            self.list_pages(mock_response),
            [older_list_url(pn) for pn in range(1, 5)])

    def test_pdf_listed_twice_downloaded_once(self):
        url = "/upload/41/2025080110000000000市政總質詢第3次.pdf"
        pages = {
            1: FIRST_PAGE,
            2: page_of(url, "/upload/41/2025110110000000000會議紀錄.pdf"),
            3: page_of(url, "/upload/41/2025110210000000000會議紀錄.pdf"),
            4: NO_LINKS_PAGE,
        }
        source, adapter, mock_response = self.adapter(
            pages=pages, older_pages=True, today=START_DAY)
        self.fetch(source, adapter)
        self.assertEqual(
            self.requested(mock_response).count(
                "https://www.tycc.gov.tw" + url),
            1)

    def test_current_list_pdf_on_older_page_downloaded_once(self):
        pages = {
            1: FIRST_PAGE,
            2: page_of(
                "/upload/41/2026100110000000000市政總質詢第1次.pdf",
                "/upload/41/2025110110000000000會議紀錄.pdf"),
            3: NO_LINKS_PAGE,
        }
        source, adapter, mock_response = self.adapter(
            pages=pages, older_pages=True, today=START_DAY)
        self.fetch(source, adapter)
        for url in FIRST_URLS:
            self.assertEqual(
                self.requested(mock_response).count(url), 1)

    def test_one_failed_page_keeps_later_pdfs(self):
        pages = {
            1: FIRST_PAGE,
            2: page_of("/upload/41/2025110110000000000會議紀錄.pdf"),
            3: page_of("/upload/41/2025110210000000000會議紀錄.pdf"),
            4: requests.ConnectionError("reset"),
            5: page_of("/upload/41/2025080110000000000市政總質詢第3次.pdf"),
            6: NO_LINKS_PAGE,
        }
        source, adapter, mock_response = self.adapter(
            pages=pages, older_pages=True, today=START_DAY)
        records, _ = self.fetch(source, adapter)
        self.assertIn(
            "TAO QA older list page fetch failed: pn=4 (ConnectionError)",
            adapter.warnings)
        self.assertIn(
            PREFIX + "2025080110000000000市政總質詢第3次.pdf",
            self.requested(mock_response))
        record_urls = {record["official_url"] for record in records}
        self.assertIn(
            PREFIX + "2025080110000000000市政總質詢第3次.pdf",
            record_urls)

    def test_three_failed_pages_in_a_row_end_scan(self):
        pages = {
            1: FIRST_PAGE,
            2: requests.ConnectionError("a"),
            3: requests.Timeout("b"),
            4: requests.ConnectionError("c"),
            5: page_of("/upload/41/2025080110000000000市政總質詢第3次.pdf"),
        }
        source, adapter, mock_response = self.adapter(
            pages=pages, older_pages=True, today=START_DAY)
        records, _ = self.fetch(source, adapter)
        for pn in (2, 3, 4):
            self.assertTrue(any(
                warning.startswith(
                    f"TAO QA older list page fetch failed: pn={pn} ")
                for warning in adapter.warnings))
        self.assertEqual(
            self.list_pages(mock_response),
            [older_list_url(pn) for pn in range(1, 5)])
        self.assertEqual(
            {record["official_url"] for record in records},
            FIRST_URL_SET)
        self.assertIn(
            "TAO QA older list pages: no police PDFs beyond the newest "
            "list (1 pages read)",
            adapter.warnings)

    def test_no_older_police_pdfs(self):
        pages = {
            1: page_of(
                "/upload/41/2026100110000000000市政總質詢第1次.pdf",
                "/upload/41/2025110110000000000會議紀錄.pdf"),
            2: NO_LINKS_PAGE,
        }
        source, adapter, mock_response = self.adapter(
            pages=pages, older_pages=True, today=START_DAY)
        self.fetch(source, adapter)
        self.assertIn(
            "TAO QA older list pages: no police PDFs beyond the newest "
            "list (2 pages read)",
            adapter.warnings)
        uploads = [url for url in self.requested(mock_response)
                   if url.startswith(PREFIX)]
        self.assertEqual(sorted(uploads), sorted(FIRST_URLS))

    def test_scan_never_passes_max_pages(self):
        pages = {pn: page_of(
            f"/upload/41/202501{pn:02d}10000000000會議紀錄{pn}.pdf")
            for pn in range(1, TaoQaAdapter.OLDER_LIST_MAX_PAGES + 5)}
        source, adapter, mock_response = self.adapter(
            pages=pages, older_pages=True, today=START_DAY)
        self.fetch(source, adapter)
        self.assertEqual(
            self.list_pages(mock_response),
            [older_list_url(pn)
             for pn in range(1, TaoQaAdapter.OLDER_LIST_MAX_PAGES + 1)])
        self.assertIn(
            f"TAO QA older list pages: no police PDFs beyond the newest "
            f"list ({TaoQaAdapter.OLDER_LIST_MAX_PAGES} pages read)",
            adapter.warnings)

    def test_older_pages_off_and_backfill_skip_scan(self):
        for kwargs in ({}, {"backfill": True, "older_pages": True}):
            source, adapter, mock_response = self.adapter(
                pages=SCAN_PAGES, **kwargs)
            self.fetch(source, adapter)
            self.assertFalse(any(
                "pn=" in url
                for url in self.requested(mock_response)))

    def test_older_list_url(self):
        self.assertEqual(
            older_list_url(1),
            "https://www.tycc.gov.tw/TC/meeting.aspx"
            "?pn=1&mid=41&c=20&b=&s=&key=")
        for bad in (0, -1, True, "3"):
            with self.assertRaises(ValueError):
                older_list_url(bad)


if __name__ == "__main__":
    unittest.main()
