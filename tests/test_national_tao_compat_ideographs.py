"""Taoyuan 第1屆 session PDFs write some characters as CJK compatibility
ideographs (identical on screen, different code point); stored records and
the audit view must hold the normal characters instead."""
import unittest

from national.answer_audit import audit_record, tao_document
from national.qa_shared import unify_ideographs
from national.tao_qa import (
    interpellation_qa_records, report_qa_records, volume_qa_records)

VOLUME_URL = "https://www.tycc.gov.tw/upload/44/2021102120334721257.pdf"
REPORT_URL = ("https://www.tycc.gov.tw/upload/41/"
              "2026092300000000000警察局工作報告及說明.pdf")
GI_URL = ("https://www.tycc.gov.tw/upload/41/"
          "2026093000000000000市政總質詢.pdf")

# The same three lines, once with the compatibility glyphs the 第1屆 session
# volumes' text layer really carries, once in the characters a reader types.
GLYPH_PAGE = ("（一）警察局（105\uf9a65月6日）\n"
              "\uf9e1議員柏坊問：請問警察局警\uf98a缺額如何補足？\n"
              "\uf9c7警察局長答：本局警\uf98a缺額將配合特考分發逐年補足。")
NORMAL_PAGE = ("（一）警察局（105年5月6日）\n"
               "李議員柏坊問：請問警察局警力缺額如何補足？\n"
               "劉警察局長答：本局警力缺額將配合特考分發逐年補足。")

REPORT_GLYPH = (
    "警察局工作報告及說明（115 年 9 月 23 日）\n"
    "\uf9e1議員柏坊問：請問警察局警\uf98a缺額如何補足？\n"
    "\uf9c7警察局長答：本局警\uf98a缺額將配合特考分發逐年補足。\n"
    "王議員大同問：請問市府如何防制詐騙集團？\n"
    "許警察局長答：本局已加強毒品查緝與掃蕩工作供參考。")
REPORT_NORMAL = (
    "警察局工作報告及說明（115 年 9 月 23 日）\n"
    "李議員柏坊問：請問警察局警力缺額如何補足？\n"
    "劉警察局長答：本局警力缺額將配合特考分發逐年補足。\n"
    "王議員大同問：請問市府如何防制詐騙集團？\n"
    "許警察局長答：本局已加強毒品查緝與掃蕩工作供參考。")

GI_GLYPH = (
    "市政總質詢（115 年 9 月 30 日）\n"
    "\uf9e1議員柏坊問：請問警察局警\uf98a缺額如何補足？\n"
    "\uf9c7警察局長答：本局警\uf98a缺額將配合特考分發逐年補足。\n"
    "王議員大同問：請問警察局如何加強巡邏？")
GI_NORMAL = (
    "市政總質詢（115 年 9 月 30 日）\n"
    "李議員柏坊問：請問警察局警力缺額如何補足？\n"
    "劉警察局長答：本局警力缺額將配合特考分發逐年補足。\n"
    "王議員大同問：請問警察局如何加強巡邏？")

GLYPH_SIX = "\uf9e1\uf9c7\uf989\uf98a\uf902\uf9a6"


def no_compat_glyph(test_case, records):
    for record in records:
        for value in record.values():
            if isinstance(value, str):
                test_case.assertFalse(
                    any("\uf900" <= ch <= "\ufaff" for ch in value))


class UnifyIdeographsTests(unittest.TestCase):
    def test_pdf_compat_glyphs_become_normal_characters(self):
        self.assertEqual(unify_ideographs(GLYPH_SIX), "李劉黎力車年")

    def test_kangxi_radical_becomes_normal_character(self):
        self.assertEqual(unify_ideographs("\u2f08"), "人")

    def test_other_characters_stay_untouched(self):
        text = "啓台臺：，（）？１２ABC"
        self.assertEqual(unify_ideographs(text), text)

    def test_empty_string_and_length_preserved(self):
        self.assertEqual(unify_ideographs(""), "")
        self.assertEqual(len(unify_ideographs(GLYPH_SIX)), len(GLYPH_SIX))

    def test_non_str_raises(self):
        with self.assertRaises(ValueError):
            unify_ideographs(None)


class VolumeQaRecordsTests(unittest.TestCase):
    def test_records_hold_normal_characters(self):
        records = volume_qa_records([GLYPH_PAGE], VOLUME_URL, 1, 3)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(len(record["external_id"].split(":")), 3)
        self.assertEqual(record["proposer"], "李柏坊")
        self.assertEqual(
            record["title"],
            "李柏坊議員問警察局：請問警察局警力缺額如何補足？")
        self.assertEqual(record["authority"], "劉警察局長")
        self.assertEqual(
            record["outcome"], "本局警力缺額將配合特考分發逐年補足。")
        self.assertEqual(record["event_date"], "2016-05-06")
        self.assertEqual(
            records, volume_qa_records([NORMAL_PAGE], VOLUME_URL, 1, 3))


class ReportAndInterpellationTests(unittest.TestCase):
    def test_report_records_equal_normal_text(self):
        glyph = report_qa_records(REPORT_GLYPH, REPORT_URL)
        self.assertTrue(glyph)
        self.assertEqual(
            glyph, report_qa_records(REPORT_NORMAL, REPORT_URL))
        self.assertEqual(glyph[0]["proposer"], "李柏坊")
        self.assertEqual(glyph[0]["authority"], "劉警察局長")
        no_compat_glyph(self, glyph)

    def test_interpellation_records_equal_normal_text(self):
        glyph = interpellation_qa_records(GI_GLYPH, GI_URL)
        self.assertTrue(glyph)
        self.assertEqual(glyph, interpellation_qa_records(GI_NORMAL, GI_URL))
        self.assertEqual(glyph[0]["proposer"], "李柏坊")
        self.assertEqual(glyph[0]["authority"], "劉警察局長")
        no_compat_glyph(self, glyph)


class AuditTests(unittest.TestCase):
    def test_corrected_record_found_in_glyph_document(self):
        record = volume_qa_records([GLYPH_PAGE], VOLUME_URL, 1, 3)[0]
        kinds = [finding["kind"]
                 for finding in audit_record(record, tao_document(GLYPH_PAGE))]
        self.assertNotIn("quote_not_found", kinds)
        self.assertNotIn("question_not_found", kinds)


class RetractedTests(unittest.TestCase):
    def _retracted(self, parse, text, url=None, **kwargs):
        retracted = []
        if url is None:
            parse(text, retracted=retracted, **kwargs)
        else:
            parse(text, url, retracted=retracted, **kwargs)
        return retracted

    def test_retracted_lists_match_for_glyph_and_normal_text(self):
        glyph_volume = GLYPH_PAGE + "\n王議員大同問：請問警察局如何加強巡邏？"
        normal_volume = NORMAL_PAGE + "\n王議員大同問：請問警察局如何加強巡邏？"
        cases = [
            (self._retracted(report_qa_records, REPORT_GLYPH, REPORT_URL),
             self._retracted(report_qa_records, REPORT_NORMAL, REPORT_URL)),
            (self._retracted(interpellation_qa_records, GI_GLYPH, GI_URL),
             self._retracted(interpellation_qa_records, GI_NORMAL, GI_URL)),
            (self._retracted(volume_qa_records, [glyph_volume], VOLUME_URL,
                             term=1, session=3),
             self._retracted(volume_qa_records, [normal_volume], VOLUME_URL,
                             term=1, session=3)),
        ]
        for glyph_retracted, normal_retracted in cases:
            self.assertTrue(glyph_retracted)
            self.assertEqual(glyph_retracted, normal_retracted)


if __name__ == "__main__":
    unittest.main()
