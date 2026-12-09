"""Tests for the Tainan proceedings list pagination in --backfill mode."""
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.tnn_qa import LIST_URL, TnnQaAdapter, qa_source
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PAGE1 = """<html><body><table><tbody>
<tr><td>2026/6/30</td><td>臺南市議會第4屆第6次定期會議事錄</td>
<td><a href="warehouse/ORCA/r6.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2026/1/15</td><td>臺南市議會第4屆第5次定期會議事錄</td>
<td><a href="warehouse/ORCA/r5.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
</tbody></table></body></html>"""

PAGE2 = """<html><body><table><tbody>
<tr><td>2024/7/1</td><td>臺南市議會第4屆第2次定期會議事錄</td>
<td><a href="warehouse/ORCA/r2.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2026/2/1</td><td>臺南市議會第4屆第5次定期會議事錄</td>
<td><a href="warehouse/ORCA/r5.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
</tbody></table></body></html>"""

EMPTY = "<html><body><table><tbody></tbody></table></body></html>"

TEXT = ("時　間：中華民國115年5月12日(二)\n"
        "李議員小明：請說明詐騙案件統計。\n"
        "警察局林局長大華：今年詐騙案件較去年同期下降約兩成。\n")

R6_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r6.pdf"
R5_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r5.pdf"
R2_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r2.pdf"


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


class TnnQaListPagesTests(unittest.TestCase):
    def adapter(self, pages, backfill):
        source = qa_source(SOURCES["N-COUNCIL-TNN"])
        adapter = TnnQaAdapter(
            source, session=Mock(headers={}), backfill=backfill)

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

    def test_backfill_reads_later_pages_until_empty(self):
        source, adapter, mock_response = self.adapter(
            {LIST_URL: PAGE1, topage(2): PAGE2}, backfill=True)
        self.fetch(source, adapter)
        self.assertEqual(
            requested_page_urls(mock_response),
            [LIST_URL, topage(2), topage(3)])
        self.assertEqual(
            downloaded_urls(mock_response), [R6_URL, R5_URL, R2_URL])

    def test_daily_mode_never_requests_topage(self):
        source, adapter, mock_response = self.adapter(
            {LIST_URL: PAGE1, topage(2): PAGE2}, backfill=False)
        self.fetch(source, adapter)
        self.assertEqual(requested_page_urls(mock_response), [LIST_URL])
        self.assertEqual(downloaded_urls(mock_response), [R6_URL])

    def test_backfill_stops_after_last_configured_page(self):
        pages = {
            LIST_URL: PAGE1,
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
        source, adapter, mock_response = self.adapter(pages, backfill=True)
        self.fetch(source, adapter)
        self.assertEqual(
            requested_page_urls(mock_response),
            [LIST_URL, topage(2), topage(3), topage(4)])

    def test_backfill_list_pages_constant(self):
        self.assertEqual(TnnQaAdapter.BACKFILL_LIST_PAGES, 4)


if __name__ == "__main__":
    unittest.main()
