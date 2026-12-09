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

BOOK1_ID = "496a0400-7cf8-4d46-819b-32bbe1753a02"
BOOK2_ID = "01afc4aa-1960-4ac7-976f-383fa0d59e1d"
BOOK1_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAnnex"
             "?cBookMdslID=" + BOOK1_ID)
BOOK2_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAnnex"
             "?cBookMdslID=" + BOOK2_ID)

INDEX_PAGE = """<html><body>
<a href="/Home/BookAgenda?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02">第4屆第8次定期會</a>
<a href="/Home/BookAgenda?cBookMdslID=01afc4aa-1960-4ac7-976f-383fa0d59e1d">第3屆第2次定期會</a>
</body></html>"""

INDEX_PAGE_EMPTY_LABEL = """<html><body>
<a href="/Home/BookAgenda?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02"></a>
</body></html>"""

BOOK1_PAGE = """<html><body>
<a href="/Mam/BookAnnex/202610/a1.pdf">9月30日王議員小明個人書面質詢及答復</a>
<a href="/Mam/BookAnnex/202610/a2.pdf">9月30日李議員大華個人書面質詢及答復</a>
</body></html>"""

BOOK2_PAGE = """<html><body>
<a href="/Mam/BookAnnex/202108/b1.pdf">7月30日陳議員一二個人書面質詢及答復</a>
<a href="/Mam/BookAnnex/202610/a1.pdf">9月30日王議員小明個人書面質詢及答復</a>
</body></html>"""

NO_REPLY_PAGE = """<html><body>
<a href="/Mam/BookAnnex/202610/x.pdf">市政總質詢順序表</a>
</body></html>"""

REPLY_TEXT = (
    "質詢事項：甲\n"
    "答復內容：乙\n"
    "承辦局（處、會）：新北市政府水利局\n")


def multi_book_index(count):
    links = "\n".join(
        f'<a href="/Home/BookAgenda?cBookMdslID='
        f'0000000{i}-0000-4000-8000-00000000000{i}">書{i}</a>'
        for i in range(1, count + 1))
    return "<html><body>\n" + links + "\n</body></html>"


def multi_book_pages(count):
    pages = {}
    for i in range(1, count + 1):
        url = ("https://ntpbook.ntp.gov.tw/Home/BookAnnex"
               f"?cBookMdslID=0000000{i}-0000-4000-8000-00000000000{i}")
        pages[url] = (
            "<html><body>\n"
            f'<a href="/Mam/BookAnnex/202610/b{i}.pdf">'
            f"9月30日王議員小明個人書面質詢及答復</a>\n"
            "</body></html>")
    return pages


class NtpQaBookSummaryTests(unittest.TestCase):
    def adapter(self, index_page=INDEX_PAGE, book_pages=None):
        source = qa_source(copy.deepcopy(SOURCES["N-COUNCIL-NWT"]))
        adapter = NtpQaAdapter(source, session=Mock(headers={}))
        pages = {INDEX_URL: index_page}
        if book_pages is None:
            book_pages = {BOOK1_URL: BOOK1_PAGE, BOOK2_URL: BOOK2_PAGE}
        pages.update(book_pages)

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
                return Mock(content=b"")
            return Mock(content=pages[url].encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter

    def fetch(self, source, adapter):
        with patch("national.adapters.ntp_qa.pdf_pages",
                   return_value=[REPLY_TEXT]):
            return adapter.fetch(source, None)

    def summary_warnings(self, adapter):
        return [w for w in adapter.warnings
                if w.startswith("NTP QA PDFs by book:")]

    def test_summary_counts_pdfs_per_book(self):
        source, adapter = self.adapter()
        self.fetch(source, adapter)
        self.assertIn(
            "NTP QA PDFs by book: 第4屆第8次定期會=2、第3屆第2次定期會=1",
            adapter.warnings)

    def test_summary_uses_book_id_prefix_when_label_empty(self):
        source, adapter = self.adapter(index_page=INDEX_PAGE_EMPTY_LABEL)
        self.fetch(source, adapter)
        self.assertIn("NTP QA PDFs by book: 496a0400=2", adapter.warnings)

    def test_summary_counts_after_cap(self):
        source, adapter = self.adapter()
        with patch.object(NtpQaAdapter, "MAX_PDFS", 1):
            self.fetch(source, adapter)
        self.assertIn("NTP QA PDFs by book: 第4屆第8次定期會=1",
                      adapter.warnings)

    def test_summary_truncates_after_six_books(self):
        source, adapter = self.adapter(
            index_page=multi_book_index(8),
            book_pages=multi_book_pages(8))
        self.fetch(source, adapter)
        summaries = self.summary_warnings(adapter)
        self.assertEqual(len(summaries), 1)
        self.assertTrue(summaries[0].endswith("書6=1 (+2 more)"))
        self.assertNotIn("書7", summaries[0])

    def test_no_summary_without_candidates(self):
        source, adapter = self.adapter(
            book_pages={BOOK1_URL: NO_REPLY_PAGE, BOOK2_URL: NO_REPLY_PAGE})
        records, cursor = self.fetch(source, adapter)
        self.assertEqual((records, cursor), ([], None))
        self.assertEqual(self.summary_warnings(adapter), [])


if __name__ == "__main__":
    unittest.main()
