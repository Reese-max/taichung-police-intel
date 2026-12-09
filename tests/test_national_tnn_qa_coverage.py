"""Tests for the TNN QA coverage warning of the Tainan proceedings council_qa adapter."""
import copy
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.tnn_qa import TnnQaAdapter, qa_source
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PAGE = """<html><body><table><tbody>
<tr><td>2026/6/30</td><td>臺南市議會第4屆第6次定期會議事錄</td>
<td><a href="warehouse/ORCA/r6.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2026/7/8</td><td>臺南市議會第4屆第10次臨時會議事錄</td>
<td><a href="warehouse/ORCA/x10.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
</tbody></table></body></html>"""

PAGE_NO_REGULAR = """<html><body><table><tbody>
<tr><td>2026/7/8</td><td>臺南市議會第4屆第10次臨時會議事錄</td>
<td><a href="warehouse/ORCA/x10.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
</tbody></table></body></html>"""

TEXT = ("時　間：中華民國115年5月12日(二)\n"
        "李議員小明：請說明詐騙案件統計。\n"
        "警察局林局長大華：今年詐騙案件較去年同期下降約兩成，本局將持續加強宣導。\n")


class TnnQaCoverageTests(unittest.TestCase):
    def adapter(self, page=PAGE):
        source = qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TNN"]))
        adapter = TnnQaAdapter(source, session=Mock(headers={}))

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
            return Mock(content=page.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter

    def fetch(self, source, adapter, pages):
        with patch("national.adapters.tnn_qa.pdf_pages", return_value=pages):
            return adapter.fetch(source, None)

    def test_coverage_warning_reports_latest_meeting_date(self):
        source, adapter = self.adapter()
        records, _ = self.fetch(source, adapter, [TEXT])
        self.assertTrue(records)
        self.assertIn(
            "TNN QA coverage: newest regular session "
            "臺南市議會第4屆第6次定期會議事錄 published 2026-06-30; "
            "latest meeting date in records: 2026-05-12",
            adapter.warnings)

    def test_coverage_warning_says_none_without_records(self):
        source, adapter = self.adapter()
        records, _ = self.fetch(source, adapter, ["沒有任何發言"])
        self.assertEqual(records, [])
        self.assertIn(
            "TNN QA coverage: newest regular session "
            "臺南市議會第4屆第6次定期會議事錄 published 2026-06-30; "
            "latest meeting date in records: none",
            adapter.warnings)

    def test_no_regular_session_means_no_coverage_warning(self):
        source, adapter = self.adapter(page=PAGE_NO_REGULAR)
        self.assertEqual(adapter.fetch(source, None), ([], None))
        self.assertFalse(any(warning.startswith("TNN QA coverage")
                             for warning in adapter.warnings))


if __name__ == "__main__":
    unittest.main()
