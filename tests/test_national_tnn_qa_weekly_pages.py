"""Tests that daily Tainan QA syncs read later list pages for rotation."""
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch

from national.adapters.tnn_qa import LIST_URL, TnnQaAdapter, qa_source
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

EMPTY = "<html><body><table><tbody></tbody></table></body></html>"

TEXT = ("時　間：中華民國115年5月12日(二)\n"
        "李議員小明：請說明詐騙案件統計。\n"
        "警察局林局長大華：今年詐騙案件較去年同期下降約兩成。\n")

R6_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r6.pdf"
R5_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r5.pdf"
R2_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r2.pdf"
R38_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r38.pdf"


def topage(n):
    return LIST_URL + "&topage=" + str(n)


def row(date, title, href):
    return (f'<tr><td>{date}</td><td>{title}</td>'
            f'<td><a href="{href}"><img src="images_icon/pdf.gif"></a></td></tr>')


def table(*rows):
    return ("<html><body><table><tbody>" + "".join(rows)
            + "</tbody></table></body></html>")


def requested_page_urls(mock_response):
    return [call.args[0] for call in mock_response.call_args_list
            if call.kwargs.get("output_file") is None]


def downloaded_urls(mock_response):
    return [call.args[0] for call in mock_response.call_args_list
            if call.kwargs.get("output_file") is not None]


PAGES = {
    LIST_URL: table(
        row("2026/6/30", "臺南市議會第4屆第6次定期會議事錄",
            "warehouse/ORCA/r6.pdf"),
        row("2026/1/15", "臺南市議會第4屆第5次定期會議事錄",
            "warehouse/ORCA/r5.pdf")),
    topage(2): table(row(
        "2024/7/1", "臺南市議會第4屆第2次定期會議事錄",
        "warehouse/ORCA/r2.pdf")),
    topage(3): table(row(
        "2024/2/5", "臺南市議會第4屆第1次定期會議事錄",
        "warehouse/ORCA/r1.pdf")),
    topage(4): table(row(
        "2023/5/4", "臺南市議會第3屆第8次定期會議事錄",
        "warehouse/ORCA/r38.pdf")),
}


class TnnQaWeeklyPagesTests(unittest.TestCase):
    def adapter(self, pages, today):
        source = qa_source(SOURCES["N-COUNCIL-TNN"])
        adapter = TnnQaAdapter(
            source, session=Mock(headers={}), today=today)

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
                return Mock()
            return Mock(content=pages.get(url, EMPTY).encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    def fetch(self, source, adapter):
        with patch("national.adapters.tnn_qa.pdf_pages", return_value=[TEXT]):
            return adapter.fetch(source, None)

    def test_daily_reads_later_pages(self):
        source, adapter, mock_response = self.adapter(
            PAGES, today=date.fromordinal(7 * 300))
        self.fetch(source, adapter)
        self.assertEqual(
            requested_page_urls(mock_response),
            [LIST_URL, topage(2), topage(3), topage(4)])

    def test_daily_rotation_reaches_page_four(self):
        # Day 4 of week 300: visit 1803, window index 3 of 4 -> r38.
        source, adapter, mock_response = self.adapter(
            PAGES, today=date.fromordinal(7 * 300 + 4))
        self.fetch(source, adapter)
        self.assertEqual(downloaded_urls(mock_response), [R38_URL])
        self.assertIn(
            "TNN QA PDF cap reached: kept 1 of 5 "
            "(rotation window 4 of 4)", adapter.warnings)

    def test_daily_rotation_reaches_page_two(self):
        # Day 2 of week 300: visit 1801, window index 1 of 4 -> r2.
        source, adapter, mock_response = self.adapter(
            PAGES, today=date.fromordinal(7 * 300 + 2))
        self.fetch(source, adapter)
        self.assertEqual(downloaded_urls(mock_response), [R2_URL])

    def test_daily_stops_at_empty_page(self):
        pages = {LIST_URL: PAGES[LIST_URL]}
        source, adapter, mock_response = self.adapter(
            pages, today=date.fromordinal(7 * 300 + 1))
        self.fetch(source, adapter)
        self.assertEqual(
            requested_page_urls(mock_response), [LIST_URL, topage(2)])
        self.assertEqual(downloaded_urls(mock_response), [R5_URL])

    def test_no_today_no_backfill_reads_page_one_only(self):
        source, adapter, mock_response = self.adapter(PAGES, today=None)
        self.fetch(source, adapter)
        self.assertEqual(requested_page_urls(mock_response), [LIST_URL])


if __name__ == "__main__":
    unittest.main()
