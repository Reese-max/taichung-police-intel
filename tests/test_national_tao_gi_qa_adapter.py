import copy
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.tao_qa import TaoQaAdapter, qa_source
from national.adapters.tao_catalog import MEETING_URL
from national.loader import normalize
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PAGE_GI_ONLY = """<html><body>
<a href="/upload/41/2026101915084497550第37次會議：市政總質詢.pdf">市政總質詢</a>
<a href="/upload/41/2026102011140941877第38次會議：市政總質詢.pdf">市政總質詢</a>
</body></html>"""

PAGE_GI_FIVE = """<html><body>
<a href="/upload/41/2026100110000000000市政總質詢第1次.pdf">市政總質詢</a>
<a href="/upload/41/2026100210000000000市政總質詢第2次.pdf">市政總質詢</a>
<a href="/upload/41/2026100310000000000市政總質詢第3次.pdf">市政總質詢</a>
<a href="/upload/41/2026100410000000000市政總質詢第4次.pdf">市政總質詢</a>
<a href="/upload/41/2026100510000000000市政總質詢第5次.pdf">市政總質詢</a>
</body></html>"""

GI_37 = ("https://www.tycc.gov.tw/upload/41/"
         "2026101915084497550第37次會議：市政總質詢.pdf")
GI_38 = ("https://www.tycc.gov.tw/upload/41/"
         "2026102011140941877第38次會議：市政總質詢.pdf")

TEXT = ("第37次會議：市政總質詢（115 年 9 月 30 日）\n"
        "王議員小明問：請說明交通違規取締。\n"
        "李警察局長答：本局已加強取締並調整勤務配置供參考。\n")

NON_POLICE_TEXT = ("第37次會議：市政總質詢（115 年 9 月 30 日）\n"
                   "王議員小明問：請說明交通違規取締。\n"
                   "交通局長答：本局已加強宣導並調整號誌時制秒數。\n")


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TAO"]))


class TaoGiQaAdapterTests(unittest.TestCase):
    def adapter(self, page=PAGE_GI_ONLY, backfill=False):
        source = derived_source()
        adapter = TaoQaAdapter(source, session=Mock(headers={}),
                               backfill=backfill)

        def respond(url, max_bytes=None):
            if url == MEETING_URL:
                return Mock(content=page.encode("utf-8"))
            return Mock(content=b"%PDF")

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    def test_fetches_interpellations_newest_first(self):
        source, adapter, mock_response = self.adapter()
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        urls = [call.args[0] for call in mock_response.call_args_list]
        self.assertEqual(urls, [MEETING_URL, GI_38, GI_37])
        self.assertEqual(len(records), 2)
        for record in records:
            self.assertEqual(record["kind"], "council_qa")
            self.assertTrue(record["external_id"].startswith("tao-gi-qa:"))
            self.assertEqual(record["case_number"], "第3屆第8次定期會 市政總質詢")
            self.assertEqual(record["event_date"], "2026-09-30")
            self.assertEqual(record["proposer"], "王小明")
            self.assertEqual(record["authority"], "李警察局長")
            self.assertEqual(normalize(source, record)["source_id"],
                             "N-COUNCIL-TAO-QA")
        self.assertTrue(any(
            warning == "TAO QA page listed no police work-report PDFs"
            for warning in adapter.warnings))

    def test_non_police_answers_yield_no_records_without_warning(self):
        source, adapter, mock_response = self.adapter()
        with patch("national.adapters.tao_qa.pdf_text",
                   return_value=NON_POLICE_TEXT):
            records, cursor = adapter.fetch(source, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertFalse(any("yielded no exchanges" in warning
                             for warning in adapter.warnings))

    def test_interpellation_cap_default_and_backfill(self):
        source, adapter, mock_response = self.adapter(page=PAGE_GI_FIVE)
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            records, _ = adapter.fetch(source, None)
        self.assertEqual(mock_response.call_count, 6)
        self.assertEqual(len(records), 5)
        self.assertFalse(any(
            warning.startswith("TAO QA interpellation cap reached")
            for warning in adapter.warnings))

        source, adapter, mock_response = self.adapter(page=PAGE_GI_FIVE,
                                                      backfill=True)
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            records, _ = adapter.fetch(source, None)
        self.assertEqual(mock_response.call_count, 6)
        self.assertEqual(len(records), 5)
        self.assertFalse(any(
            warning.startswith("TAO QA interpellation cap reached")
            for warning in adapter.warnings))

    def test_interpellation_cap_constants(self):
        self.assertEqual(TaoQaAdapter.MAX_INTERPELLATIONS, 4)
        self.assertEqual(TaoQaAdapter.BACKFILL_MAX_INTERPELLATIONS, 16)

    def test_unreadable_interpellation_pdf_warns_and_returns(self):
        source, adapter, mock_response = self.adapter()
        with patch("national.adapters.tao_qa.pdf_text",
                   side_effect=ValueError("unreadable PDF")):
            records, cursor = adapter.fetch(source, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertTrue(any("could not read PDF text" in warning
                            for warning in adapter.warnings))


if __name__ == "__main__":
    unittest.main()
