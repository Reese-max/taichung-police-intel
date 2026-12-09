import copy
import io
import json
import unittest
from unittest.mock import Mock, patch
from requests.exceptions import ConnectTimeout

from intel_v2.http_fetch import RobotsDisallowed

from national.adapters.tnn_qa import (
    LIST_URL,
    QA_SOURCE_ID,
    TnnQaAdapter,
    pdf_pages,
    qa_source,
)
from national.loader import normalize
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PAGE = """<html><body><table><tbody>
<tr><td>2026/6/30</td><td>臺南市議會第4屆第6次定期會議事錄</td>
<td><a href="warehouse/ORCA/r6.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2026/1/15</td><td>臺南市議會第4屆第5次定期會議事錄</td>
<td><a href="warehouse/ORCA/r5.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2026/7/8</td><td>臺南市議會第4屆第10次臨時會議事錄</td>
<td><a href="warehouse/ORCA/x10.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
</tbody></table></body></html>"""

EMPTY_PAGE = "<html><body><table><tbody></tbody></table></body></html>"

TEXT = ("時　間：中華民國115年5月12日(二)\n"
        "李議員小明：請說明詐騙案件統計。\n"
        "警察局林局長大華：今年詐騙案件較去年同期下降約兩成。\n")

R6_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r6.pdf"
R5_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r5.pdf"
R4_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r4.pdf"

THREE_PAGE = """<html><body><table><tbody>
<tr><td>2026/6/30</td><td>臺南市議會第4屆第6次定期會議事錄</td>
<td><a href="warehouse/ORCA/r6.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2026/1/15</td><td>臺南市議會第4屆第5次定期會議事錄</td>
<td><a href="warehouse/ORCA/r5.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2025/6/30</td><td>臺南市議會第4屆第4次定期會議事錄</td>
<td><a href="warehouse/ORCA/r4.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
</tbody></table></body></html>"""

NO_EXCHANGE_TEXT = ("時間：中華民國115年5月12日(二)\n"
                    "李議員小明：請說明詐騙案件統計。\n")

NO_SPEAKER_TEXT = "時間：中華民國115年5月12日(二)\n封面頁：沒有發言。\n"


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TNN"]))


class QaSourceTests(unittest.TestCase):
    def test_derives_registry_row(self):
        row = SOURCES["N-COUNCIL-TNN"]
        before = copy.deepcopy(row)
        source = qa_source(row)
        self.assertEqual(source["national_source_id"], "N-COUNCIL-TNN-QA")
        self.assertEqual(source["endpoints"], [LIST_URL])
        self.assertEqual(source["scope"],
                         {"jurisdiction": "臺南市", "refresh_days": 7})
        self.assertIn("proposer", source["public_fields"])
        self.assertIn("outcome", source["public_fields"])
        self.assertIsNone(source["known_bill_count"])
        self.assertIsNone(source["capacity_estimate_mb"])
        self.assertEqual(row, before)

    def test_rejects_other_rows(self):
        with self.assertRaises(ValueError):
            qa_source(SOURCES["N-COUNCIL-TXG"])
        with self.assertRaises(ValueError):
            qa_source(None)


class TnnQaAdapterTests(unittest.TestCase):
    def adapter(self, page=PAGE):
        source = derived_source()
        adapter = TnnQaAdapter(source, session=Mock(headers={}))
        responses = []

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
            response = Mock(content=page.encode("utf-8"))
            responses.append(response)
            return response

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response, responses

    def test_fetch_emits_council_qa_record(self):
        source, adapter, mock_response, responses = self.adapter()
        with patch("national.adapters.tnn_qa.pdf_pages", return_value=[TEXT]):
            records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 1)
        urls = [call.args[0] for call in mock_response.call_args_list]
        self.assertEqual(urls, [LIST_URL, R6_URL])
        self.assertIsNotNone(
            mock_response.call_args_list[1].kwargs.get("output_file"))
        record = records[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["event_date"], "2026-05-12")
        self.assertEqual(record["proposer"], "李小明")
        self.assertTrue(record["external_id"].startswith("tnn-qa:"))
        self.assertEqual(record["official_url"], R6_URL + "#page=1")
        self.assertEqual(normalize(source, record)["source_id"],
                         "N-COUNCIL-TNN-QA")
        self.assertTrue(any(warning.startswith("TNN QA PDF cap reached")
                            for warning in adapter.warnings))
        for response in responses:
            response.close.assert_called_once_with()

    def test_cap_two_fetches_two_regular_pdfs(self):
        source, adapter, mock_response, _ = self.adapter()
        with patch.object(TnnQaAdapter, "MAX_PDFS", 2), \
                patch("national.adapters.tnn_qa.pdf_pages", return_value=[TEXT]):
            adapter.fetch(source, None)
        urls = [call.args[0] for call in mock_response.call_args_list]
        self.assertEqual(urls, [LIST_URL, R6_URL, R5_URL])

    def test_unreadable_pdf_warns_and_keeps_others(self):
        source, adapter, _, _ = self.adapter(page=THREE_PAGE)
        with patch.object(TnnQaAdapter, "MAX_PDFS", 3), \
                patch("national.adapters.tnn_qa.pdf_pages",
                      side_effect=[ValueError("unreadable PDF"), [TEXT], [TEXT]]):
            records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 2)
        self.assertTrue(any(
            warning == ("TNN QA PDF fetch failed: "
                        "臺南市議會第4屆第6次定期會議事錄: ValueError")
            for warning in adapter.warnings))

    def test_all_unreadable_pdfs_raise(self):
        source, adapter, _, _ = self.adapter(page=THREE_PAGE)
        with patch.object(TnnQaAdapter, "MAX_PDFS", 3), \
                patch("national.adapters.tnn_qa.pdf_pages",
                      side_effect=ValueError("unreadable PDF")):
            with self.assertRaises(ValueError):
                adapter.fetch(source, None)
        self.assertTrue(all(
            warning.startswith("TNN QA PDF fetch failed:")
            for warning in adapter.warnings
            if "fetch failed" in warning))

    def test_fetch_skips_timed_out_pdf_and_keeps_others(self):
        source, adapter, mock_response, _ = self.adapter(page=THREE_PAGE)
        with patch.object(TnnQaAdapter, "MAX_PDFS", 3), \
                patch("national.adapters.tnn_qa.pdf_pages",
                      side_effect=[[TEXT], ConnectTimeout("連線逾時"), [TEXT]]):
            records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 2)
        self.assertTrue(any(
            warning.startswith(
                "TNN QA PDF fetch failed: 臺南市議會第4屆第5次定期會議事錄: "
                "ConnectTimeout")
            for warning in adapter.warnings))
        self.assertEqual(
            [call.args[0] for call in mock_response.call_args_list
             if call.kwargs.get("output_file") is not None],
            [R6_URL, R5_URL, R4_URL])

    def test_fetch_all_pdfs_failing_raises(self):
        source, adapter, _, _ = self.adapter(page=THREE_PAGE)
        with patch.object(TnnQaAdapter, "MAX_PDFS", 3), \
                patch("national.adapters.tnn_qa.pdf_pages",
                      side_effect=ConnectTimeout("連線逾時")):
            with self.assertRaises(ConnectTimeout):
                adapter.fetch(source, None)
        self.assertTrue(all(
            warning.startswith("TNN QA PDF fetch failed:")
            for warning in adapter.warnings
            if "fetch failed" in warning))

    def test_fetch_robots_disallowed_aborts(self):
        source, adapter, _, _ = self.adapter(page=THREE_PAGE)
        with patch.object(TnnQaAdapter, "MAX_PDFS", 3), \
                patch("national.adapters.tnn_qa.pdf_pages",
                      side_effect=[[TEXT], RobotsDisallowed("robots"), [TEXT]]):
            with self.assertRaises(RobotsDisallowed):
                adapter.fetch(source, None)

    def test_no_exchanges_warning_includes_first_speaker_line(self):
        source, adapter, _, _ = self.adapter()
        with patch("national.adapters.tnn_qa.pdf_pages",
                   return_value=[NO_EXCHANGE_TEXT]):
            records, cursor = adapter.fetch(source, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertTrue(any(
            warning == ("TNN QA proceedings yielded no exchanges: "
                        "臺南市議會第4屆第6次定期會議事錄: "
                        "李議員小明：請說明詐騙案件統計。")
            for warning in adapter.warnings))

    def test_no_exchanges_warning_reports_no_speaker_lines(self):
        source, adapter, _, _ = self.adapter()
        with patch("national.adapters.tnn_qa.pdf_pages",
                   return_value=[NO_SPEAKER_TEXT]):
            records, cursor = adapter.fetch(source, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertTrue(any(
            warning == ("TNN QA proceedings yielded no exchanges: "
                        "臺南市議會第4屆第6次定期會議事錄: "
                        "no speaker lines")
            for warning in adapter.warnings))

    def test_page_without_regular_pdfs_warns(self):
        source, adapter, mock_response, _ = self.adapter(page=EMPTY_PAGE)
        records, cursor = adapter.fetch(source, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertTrue(adapter.warnings)
        self.assertEqual(mock_response.call_count, 1)

    def test_resume_cursor_is_rejected(self):
        source, adapter, _, _ = self.adapter()
        with self.assertRaises(ValueError):
            adapter.fetch(source, "x")


class PdfPagesTests(unittest.TestCase):
    def test_rejects_unreadable_pdf(self):
        with self.assertRaises(ValueError):
            pdf_pages(io.BytesIO(b"not a pdf"))

    def test_rejects_non_file_handle(self):
        with self.assertRaises(ValueError):
            pdf_pages("text")


if __name__ == "__main__":
    unittest.main()
