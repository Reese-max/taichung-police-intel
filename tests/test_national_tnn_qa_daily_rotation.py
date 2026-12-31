"""Tests for the daily one-PDF rotation of the Tainan proceedings council_qa adapter."""
import copy
from datetime import date
import json
import unittest
from unittest.mock import Mock, patch

from intel_v2.http_fetch import RobotsDisallowed

from national.adapters.tnn_qa import TnnQaAdapter, qa_source
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PAGE = """<html><body><table><tbody>
<tr><td>2026/6/30</td><td>臺南市議會第4屆第6次定期會議事錄</td>
<td><a href="warehouse/ORCA/r6.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2026/1/15</td><td>臺南市議會第4屆第5次定期會議事錄</td>
<td><a href="warehouse/ORCA/r5.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2025/6/30</td><td>臺南市議會第4屆第4次定期會議事錄</td>
<td><a href="warehouse/ORCA/r4.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2025/1/15</td><td>臺南市議會第4屆第3次定期會議事錄</td>
<td><a href="warehouse/ORCA/r3.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2026/7/8</td><td>臺南市議會第4屆第10次臨時會議事錄</td>
<td><a href="warehouse/ORCA/x10.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
</tbody></table></body></html>"""

PAGE_ONE = """<html><body><table><tbody>
<tr><td>2026/6/30</td><td>臺南市議會第4屆第6次定期會議事錄</td>
<td><a href="warehouse/ORCA/r6.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
<tr><td>2026/7/8</td><td>臺南市議會第4屆第10次臨時會議事錄</td>
<td><a href="warehouse/ORCA/x10.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
</tbody></table></body></html>"""

TEXT = ("時　間：中華民國115年5月12日(二)\n"
        "李議員小明：請說明詐騙案件統計。\n"
        "警察局林局長大華：今年詐騙案件較去年同期下降約兩成。\n")

NO_EXCHANGE_TEXT = ("時間：中華民國115年5月12日(二)\n"
                    "李議員小明：請說明詐騙案件統計。\n")

BASE_URL = "https://www.tncc.gov.tw/warehouse/ORCA/"
R6_URL = BASE_URL + "r6.pdf"
R5_URL = BASE_URL + "r5.pdf"
R4_URL = BASE_URL + "r4.pdf"
R3_URL = BASE_URL + "r3.pdf"
X10_URL = BASE_URL + "x10.pdf"


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TNN"]))


def downloaded_urls(mock_response):
    return [call.args[0] for call in mock_response.call_args_list
            if call.kwargs.get("output_file") is not None]


class TnnQaDailyRotationTests(unittest.TestCase):
    def adapter(self, ordinal, page=PAGE):
        source = derived_source()
        adapter = TnnQaAdapter(
            source, session=Mock(headers={}),
            today=date.fromordinal(ordinal))

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
            return Mock(content=page.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    def fetch(self, source, adapter, **patch_kwargs):
        if not patch_kwargs:
            patch_kwargs = {"return_value": [TEXT]}
        with patch("national.adapters.tnn_qa.pdf_pages", **patch_kwargs):
            return adapter.fetch(source, None)

    def test_scope_refresh_days_is_one(self):
        self.assertEqual(
            derived_source()["scope"],
            {"jurisdiction": "臺南市", "refresh_days": 1})

    def test_newest_session_day(self):
        # Ordinal 2100 is 7 * 300: one day in seven re-reads the newest.
        source, adapter, mock_response = self.adapter(2100)
        self.fetch(source, adapter)
        self.assertEqual(downloaded_urls(mock_response), [R6_URL])
        self.assertIn(
            "TNN QA PDF cap reached: kept 1 of 4 (newest session day)",
            adapter.warnings)

    def test_older_days_step_through_windows(self):
        expected = {2101: [R5_URL], 2102: [R4_URL], 2103: [R3_URL]}
        for ordinal, urls in expected.items():
            with self.subTest(ordinal=ordinal):
                source, adapter, mock_response = self.adapter(ordinal)
                self.fetch(source, adapter)
                self.assertEqual(downloaded_urls(mock_response), urls)
                if ordinal == 2101:
                    self.assertIn(
                        "TNN QA PDF cap reached: kept 1 of 4 "
                        "(rotation window 1 of 3)", adapter.warnings)

    def test_week_boundary_keeps_stepping(self):
        # The last older-PDF day of week 300 and the first of week 301
        # read consecutive windows; day 0 of week 301 re-reads r6.
        expected = {2106: [R3_URL], 2107: [R6_URL], 2108: [R5_URL]}
        for ordinal, urls in expected.items():
            with self.subTest(ordinal=ordinal):
                source, adapter, mock_response = self.adapter(ordinal)
                self.fetch(source, adapter)
                self.assertEqual(downloaded_urls(mock_response), urls)

    def test_older_pdf_without_exchanges_falls_back_to_newest(self):
        source, adapter, mock_response = self.adapter(2101)
        records, cursor = self.fetch(
            source, adapter, side_effect=[[NO_EXCHANGE_TEXT], [TEXT]])
        self.assertEqual(downloaded_urls(mock_response), [R5_URL, R6_URL])
        self.assertEqual(len(records), 1)
        self.assertTrue(records[0]["official_url"].startswith(R6_URL))

    def test_unreadable_older_pdf_falls_back_to_newest(self):
        source, adapter, mock_response = self.adapter(2101)
        records, cursor = self.fetch(
            source, adapter,
            side_effect=[ValueError("unreadable PDF"), [TEXT]])
        self.assertEqual(downloaded_urls(mock_response), [R5_URL, R6_URL])
        self.assertEqual(len(records), 1)
        failed = [warning for warning in adapter.warnings
                  if warning.startswith("TNN QA PDF fetch failed:")]
        self.assertEqual(len(failed), 1)

    def test_every_pdf_failing_raises(self):
        source, adapter, mock_response = self.adapter(2101)
        with self.assertRaises(ValueError):
            self.fetch(source, adapter,
                       side_effect=ValueError("unreadable PDF"))
        self.assertEqual(downloaded_urls(mock_response), [R5_URL, R6_URL])

    def test_robots_disallowed_aborts_without_fallback(self):
        source, adapter, mock_response = self.adapter(2101)
        with self.assertRaises(RobotsDisallowed):
            self.fetch(source, adapter,
                       side_effect=RobotsDisallowed("robots"))
        self.assertEqual(downloaded_urls(mock_response), [R5_URL])

    def test_single_regular_session_reads_newest_every_day(self):
        for ordinal in (2100, 2101):
            with self.subTest(ordinal=ordinal):
                source, adapter, mock_response = self.adapter(
                    ordinal, page=PAGE_ONE)
                self.fetch(source, adapter)
                self.assertEqual(downloaded_urls(mock_response), [R6_URL])
                self.assertFalse(any(
                    warning.startswith("TNN QA PDF cap reached")
                    for warning in adapter.warnings))

    def test_single_session_without_exchanges_reads_once(self):
        source, adapter, mock_response = self.adapter(2101, page=PAGE_ONE)
        records, cursor = self.fetch(
            source, adapter, return_value=[NO_EXCHANGE_TEXT])
        self.assertEqual(records, [])
        self.assertEqual(downloaded_urls(mock_response), [R6_URL])

    def test_extraordinary_session_never_downloaded(self):
        for ordinal in range(2100, 2108):
            with self.subTest(ordinal=ordinal):
                source, adapter, mock_response = self.adapter(ordinal)
                self.fetch(source, adapter)
                self.assertNotIn(X10_URL, downloaded_urls(mock_response))


if __name__ == "__main__":
    unittest.main()
