"""Tests for multi-page list fetching in --backfill mode of the Tainan QA adapter."""
import copy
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
<tr><td>2026/1/15</td><td>臺南市議會第4屆第5次定期會議事錄</td>
<td><a href="warehouse/ORCA/r5.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
</tbody></table></body></html>"""

EMPTY_PAGE = "<html><body><table><tbody></tbody></table></body></html>"

TEXT = ("時　間：中華民國115年5月12日(二)\n"
        "李議員小明：請說明詐騙案件統計。\n"
        "警察局林局長大華：今年詐騙案件較去年同期下降約兩成。\n")

R6_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r6.pdf"
R5_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r5.pdf"
R2_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r2.pdf"


def list_urls(mock_response):
    return [call.args[0] for call in mock_response.call_args_list
            if call.kwargs.get("output_file") is None]


def downloaded_urls(mock_response):
    return [call.args[0] for call in mock_response.call_args_list
            if call.kwargs.get("output_file") is not None]


class TnnQaListPagesTests(unittest.TestCase):
    def adapter(self, pages, backfill=False):
        source = qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TNN"]))
        adapter = TnnQaAdapter(
            source, session=Mock(headers={}), backfill=backfill)

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
                return Mock()
            return Mock(content=pages.get(url, EMPTY_PAGE).encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    def test_backfill_reads_list_pages_until_empty(self):
        source, adapter, mock_response = self.adapter(
            {LIST_URL: PAGE1, LIST_URL + "&topage=2": PAGE2},
            backfill=True)
        with patch("national.adapters.tnn_qa.pdf_pages", return_value=[TEXT]):
            adapter.fetch(source, None)
        self.assertEqual(list_urls(mock_response),
                         [LIST_URL,
                          LIST_URL + "&topage=2",
                          LIST_URL + "&topage=3"])
        self.assertEqual(downloaded_urls(mock_response),
                         [R6_URL, R5_URL, R2_URL])
        self.assertEqual(downloaded_urls(mock_response).count(R5_URL), 1)

    def test_daily_reads_page_one_only(self):
        source, adapter, mock_response = self.adapter(
            {LIST_URL: PAGE1, LIST_URL + "&topage=2": PAGE2},
            backfill=False)
        with patch("national.adapters.tnn_qa.pdf_pages", return_value=[TEXT]):
            adapter.fetch(source, None)
        self.assertEqual(list_urls(mock_response), [LIST_URL])
        self.assertEqual(downloaded_urls(mock_response), [R6_URL])

    def test_backfill_stops_at_backfill_list_pages(self):
        pages = {LIST_URL: PAGE1}
        for n in range(2, 7):
            pages[LIST_URL + "&topage=" + str(n)] = (
                "<html><body><table><tbody>"
                "<tr><td>2024/7/1</td>"
                "<td>臺南市議會第4屆第" + str(n) + "次定期會議事錄</td>"
                "<td><a href=\"warehouse/ORCA/rn" + str(n) + ".pdf\">"
                "<img src=\"images_icon/pdf.gif\"></a></td></tr>"
                "</tbody></table></body></html>")
        source, adapter, mock_response = self.adapter(pages, backfill=True)
        with patch("national.adapters.tnn_qa.pdf_pages", return_value=[TEXT]):
            adapter.fetch(source, None)
        self.assertEqual(
            list_urls(mock_response),
            [LIST_URL] + [LIST_URL + "&topage=" + str(n) for n in (2, 3, 4)])

    def test_backfill_list_pages_constant(self):
        self.assertEqual(TnnQaAdapter.BACKFILL_LIST_PAGES, 4)


if __name__ == "__main__":
    unittest.main()
