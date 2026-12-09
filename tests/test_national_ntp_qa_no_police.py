import copy
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.ntp_qa import (
    INDEX_URL,
    NtpQaAdapter,
    qa_source,
)
from national.ntp_dq import reply_agency_labels
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

BOOK1_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAnnex"
             "?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02")
BOOK2_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAnnex"
             "?cBookMdslID=01afc4aa-1960-4ac7-976f-383fa0d59e1d")
X1_URL = "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/x1.pdf"

INDEX_PAGE = """<html><body>
<a href="/Home/BookAgenda?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02">第4屆第8次定期會</a>
<a href="/Home/BookAgenda?cBookMdslID=01afc4aa-1960-4ac7-976f-383fa0d59e1d">第3屆第2次定期會</a>
</body></html>"""

BOOK1_PAGE = """<html><body>
<a href="/Mam/BookAnnex/202610/a.pdf">市政總質詢順序表</a>
<a href="/Mam/BookAnnex/202108/x1.pdf">7月30日王議員小明個人書面質詢及答復</a>
</body></html>"""

BOOK2_PAGE = """<html><body>
<a href="/Mam/BookAnnex/202108/x1.pdf">7月30日王議員小明個人書面質詢及答復</a>
<a href="/Mam/BookAnnex/202201/x2.pdf">12月20日李議員大華書面質詢</a>
</body></html>"""

TWO_AGENCIES_TEXT = (
    "質詢事項：請說明淹水。\n"
    "答復內容：已加強抽水。\n"
    "承辦局（處、會）：新北市政府水利局\n"
    "質詢事項：請說明疫苗。\n"
    "答復內容：已增設站點。\n"
    "承辦局（處、會）：新北市政府衛生局\n")

NO_AGENCY_TEXT = (
    "質詢事項：請說明淹水。\n"
    "答復內容：已加強抽水。\n")

POLICE_TEXT = (
    "質詢事項：請說明治安。\n"
    "答復內容：已加強巡邏。\n"
    "承辦局（處、會）：新北市政府警察局\n")


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-NWT"]))


class ReplyAgencyLabelsTests(unittest.TestCase):
    def test_counts_blocks_and_lists_distinct_labels(self):
        text = ("質詢事項：甲\n"
                "答復內容：乙\n"
                "承辦局（處、會）：新北市政府水利局\n"
                "質詢事項：丙\n"
                "答復內容：丁\n"
                "承辦局(處、會)：新北市政府衛生局\n"
                "質詢事項：戊\n"
                "答復內容：己\n"
                "承辦局（處、會）：新北市政府水利局\n")
        self.assertEqual(
            reply_agency_labels(text),
            {"blocks": 3,
             "labels": ["新北市政府水利局", "新北市政府衛生局"]})

    def test_rejects_non_str(self):
        with self.assertRaises(ValueError):
            reply_agency_labels(None)

    def test_label_cut_to_20_chars(self):
        text = "承辦局（處、會）：" + "局" * 25 + "\n"
        self.assertEqual(reply_agency_labels(text)["labels"], ["局" * 20])


class NtpQaNoPoliceWarningTests(unittest.TestCase):
    def adapter(self):
        source = derived_source()
        adapter = NtpQaAdapter(source, session=Mock(headers={}))
        pages = {INDEX_URL: INDEX_PAGE, BOOK1_URL: BOOK1_PAGE,
                 BOOK2_URL: BOOK2_PAGE}

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
                response = Mock(content=b"")
            else:
                response = Mock(content=pages[url].encode("utf-8"))
            return response

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter

    def test_warning_lists_blocks_and_agency_labels(self):
        source, adapter = self.adapter()
        with patch("national.adapters.ntp_qa.pdf_pages",
                   return_value=[TWO_AGENCIES_TEXT]):
            records, cursor = adapter.fetch(source, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertIn(
            "NTP QA found no police replies in 1 PDFs; "
            "質詢事項 blocks: 2; "
            "承辦局 labels seen: 新北市政府水利局、新北市政府衛生局",
            adapter.warnings)

    def test_warning_shows_none_without_labels(self):
        source, adapter = self.adapter()
        with patch("national.adapters.ntp_qa.pdf_pages",
                   return_value=[NO_AGENCY_TEXT]):
            records, cursor = adapter.fetch(source, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertIn(
            "NTP QA found no police replies in 1 PDFs; "
            "質詢事項 blocks: 1; 承辦局 labels seen: none",
            adapter.warnings)

    def test_police_record_means_no_such_warning(self):
        source, adapter = self.adapter()
        with patch("national.adapters.ntp_qa.pdf_pages",
                   return_value=[POLICE_TEXT]):
            records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 1)
        self.assertFalse(any(
            warning.startswith("NTP QA found no police replies")
            for warning in adapter.warnings))

    def test_warning_truncates_label_list(self):
        source, adapter = self.adapter()
        stats = {"blocks": 14, "labels": [f"局{i}" for i in range(14)]}
        with patch("national.adapters.ntp_qa.pdf_pages", return_value=[""]), \
                patch("national.adapters.ntp_qa.reply_agency_labels",
                      return_value=stats):
            records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertTrue(any(
            warning.endswith(
                "局0、局1、局2、局3、局4、局5、局6、局7、局8、局9、"
                "局10、局11 (+2 more)")
            for warning in adapter.warnings))


if __name__ == "__main__":
    unittest.main()
