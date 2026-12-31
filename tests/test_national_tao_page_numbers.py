import sys
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from national.adapters.tao_qa import pdf_text
from national.answer_audit import audit_record, tao_document
from national.tao_qa import (
    interpellation_qa_records, report_qa_records, strip_page_numbers)


def _full_width(n):
    return "".join(chr(ord("０") + int(d)) for d in str(n))


SHAPES = (
    lambda n: str(n),
    lambda n: "．" + str(n) + "．",
    lambda n: "- " + str(n) + " -",
    lambda n: "第" + str(n) + "頁",
    lambda n: "第" + str(n) + "頁共71頁",
    lambda n: "第" + str(n) + "頁，共71頁",
    lambda n: str(n) + "/71",
    _full_width,
)


class _FakePage:
    def __init__(self, text):
        self._text = text

    def extract_text(self):
        return self._text


def _fake_pypdf(*texts):
    reader = SimpleNamespace(
        is_encrypted=False, pages=[_FakePage(text) for text in texts])
    return SimpleNamespace(PdfReader=lambda *args, **kwargs: reader)


def _pdf_text(*texts):
    with patch.dict(sys.modules, {"pypdf": _fake_pypdf(*texts)}):
        return pdf_text(b"fake pdf")


PAGE1 = ("(二十)警察局（115 年 9 月 3 日）\n"
         "陳議員雅倫問：請問警察局今年酒駕取締件數是多少？\n"
         "廖警察局長答：今年本局取締酒駕共\n"
         "12")
PAGE2 = ("一千二百件，較去年同期增加一成。\n"
         "李議員家豪問：請問路口監視器何時修復？\n"
         "廖警察局長答：監視器預計年底前全數修復完成並啟用。\n"
         "13")
PLAIN_TEXT = "\n".join((
    "(二十)警察局（115 年 9 月 3 日）",
    "陳議員雅倫問：請問警察局今年酒駕取締件數是多少？",
    "廖警察局長答：今年本局取締酒駕共",
    "一千二百件，較去年同期增加一成。",
    "李議員家豪問：請問路口監視器何時修復？",
    "廖警察局長答：監視器預計年底前全數修復完成並啟用。"))
REPORT_URL = ("https://www.tycc.gov.tw/upload/41/"
              "2026092300000000000警察局工作報告及說明.pdf")
GI_URL = ("https://www.tycc.gov.tw/upload/41/"
          "2026092300000000000市政總質詢.pdf")
EXPECTED_OUTCOME = "今年本局取締酒駕共一千二百件，較去年同期增加一成。"


class StripPageNumbersTest(unittest.TestCase):
    def test_every_shape_blanked_at_page_edges(self):
        for shape in SHAPES:
            for position in ("bottom", "top"):
                with self.subTest(shape=shape(12), position=position):
                    if position == "bottom":
                        pages = ["內容一\n" + shape(12),
                                 "內容二\n" + shape(13)]
                        want = ["內容一\n", "內容二\n"]
                    else:
                        pages = [shape(12) + "\n內容一",
                                 shape(13) + "\n內容二"]
                        want = ["\n內容一", "\n內容二"]
                    self.assertEqual(strip_page_numbers(pages), want)

    def test_shared_offset_required(self):
        self.assertEqual(
            strip_page_numbers(["內容\n12", "內容\n35", "內容\n14"]),
            ["內容\n", "內容\n35", "內容\n"])

    def test_non_candidates_kept(self):
        self.assertEqual(
            strip_page_numbers(["一\n12\n二", "三\n13\n四"]),
            ["一\n12\n二", "三\n13\n四"])
        self.assertEqual(
            strip_page_numbers(
                ["內容\n今年取締共1200件", "去年同類案件1100件\n內容"]),
            ["內容\n今年取締共1200件", "去年同類案件1100件\n內容"])
        self.assertEqual(strip_page_numbers(["內容\n12"]), ["內容\n12"])
        self.assertEqual(strip_page_numbers([]), [])

    def test_bad_arguments(self):
        for bad in ("12", b"12", ["一", 12], None):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                strip_page_numbers(bad)


class PdfTextPageNumbersTest(unittest.TestCase):
    def _check_records(self, records, parse, url):
        outcomes = [record["outcome"] for record in records
                    if record["proposer"] == "陳雅倫"]
        self.assertIn(EXPECTED_OUTCOME, outcomes)
        for record in records:
            if record["proposer"] == "李家豪":
                self.assertNotIn("13", record["outcome"] or "")
        self.assertEqual(
            [record["external_id"] for record in records],
            [record["external_id"] for record in parse(PLAIN_TEXT, url)])

    def test_report_qa_records(self):
        text = _pdf_text(PAGE1, PAGE2)
        self.assertIn("取締酒駕共\n\n一千二百件", text)
        self._check_records(
            report_qa_records(text, REPORT_URL), report_qa_records, REPORT_URL)

    def test_interpellation_qa_records(self):
        text = _pdf_text(PAGE1, PAGE2)
        self._check_records(
            interpellation_qa_records(text, GI_URL),
            interpellation_qa_records, GI_URL)

    def test_audit_finds_quote(self):
        records = report_qa_records(_pdf_text(PAGE1, PAGE2), REPORT_URL)
        record = next(r for r in records
                      if r["proposer"] == "陳雅倫"
                      and r["outcome"] == EXPECTED_OUTCOME)
        findings = audit_record(record, tao_document(_pdf_text(PAGE1, PAGE2)))
        self.assertNotIn("quote_not_found",
                         [finding["kind"] for finding in findings])


if __name__ == "__main__":
    unittest.main()
