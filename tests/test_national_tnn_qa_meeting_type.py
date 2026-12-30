"""Tainan council_qa records carry the meeting type printed in the page head."""
import unittest

from national.tnn_qa import (page_header_type, page_meeting_types,
                             proceedings_qa_records, qa_case_number,
                             TNN_QA_CASE_NUMBER)

PDF_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r6.pdf"
QUESTION = "陳議員小明：請問警察局，如何改善警力配置與勤務安排？"
ANSWER = "警察局林局長大華：我們將增加警力配置，並持續改善各分局勤務安排。"
BODY = QUESTION + "\n" + ANSWER
GENERAL_HEADER = "第4屆第7次定期會市政總質詢 866"
REPORT_HEADER = "第 3 屆第 3 次定期會市政府業務報告及質詢 1768"
GENERAL_LABEL = "臺南市議會議事錄 市政總質詢"
REPORT_LABEL = "臺南市議會議事錄 業務質詢（市政府業務報告及質詢）"


def case_numbers(pages):
    return [record["case_number"] for record in proceedings_qa_records(pages, PDF_URL)]


class PageHeaderTypeTests(unittest.TestCase):
    def test_reads_the_type_with_the_page_number_on_either_side(self):
        self.assertEqual(page_header_type(GENERAL_HEADER), "市政總質詢")
        self.assertEqual(page_header_type("866 第4屆第7次定期會市政總質詢"),
                         "市政總質詢")
        self.assertEqual(page_header_type(" ".join(GENERAL_HEADER)),
                         "市政總質詢")
        self.assertEqual(page_header_type(REPORT_HEADER), "市政府業務報告及質詢")

    def test_ignores_lines_that_do_not_name_a_type(self):
        for header in ("第4屆第7次定期會發言紀錄 3178",
                       "第4屆第7次定期會發言記錄 3178",
                       "第4屆第7次定期會議事錄 55", ""):
            self.assertIsNone(page_header_type(header))
        self.assertIsNone(
            page_header_type("我在第4屆第7次定期會市政總質詢 866 頁說過"))

    def test_two_types_on_one_page_and_non_str_input(self):
        self.assertIsNone(page_header_type(
            GENERAL_HEADER + "\n" + "第4屆第7次定期會業務質詢 55"))
        with self.assertRaises(ValueError):
            page_header_type(None)

    def test_qa_case_number_labels(self):
        self.assertEqual(qa_case_number("市政總質詢"), GENERAL_LABEL)
        self.assertEqual(qa_case_number("業務質詢"), "臺南市議會議事錄 業務質詢")
        self.assertEqual(qa_case_number("市政府業務報告及質詢"), REPORT_LABEL)
        self.assertEqual(qa_case_number("業務報告及質詢"),
                         "臺南市議會議事錄 業務質詢（業務報告及質詢）")
        for other in (None, "業務報告", "施政報告", "施政報告及質詢", "議案審議"):
            self.assertEqual(qa_case_number(other), TNN_QA_CASE_NUMBER)


class PageMeetingTypesTests(unittest.TestCase):
    def test_neighbouring_pages_of_one_type_fill_a_gap(self):
        self.assertEqual(
            page_meeting_types([GENERAL_HEADER, BODY, GENERAL_HEADER]),
            ["市政總質詢", "市政總質詢", "市政總質詢"])
        self.assertEqual(case_numbers([GENERAL_HEADER, BODY, GENERAL_HEADER]),
                         [GENERAL_LABEL])

    def test_mixed_neighbours_and_one_sided_neighbours_stay_plain(self):
        self.assertIsNone(
            page_meeting_types([GENERAL_HEADER, BODY, REPORT_HEADER])[1])
        self.assertEqual(case_numbers([GENERAL_HEADER, BODY, REPORT_HEADER]),
                         [TNN_QA_CASE_NUMBER])
        self.assertEqual(
            page_meeting_types([GENERAL_HEADER, BODY]), ["市政總質詢", None])
        self.assertEqual(
            page_meeting_types([BODY, GENERAL_HEADER]), [None, "市政總質詢"])
        self.assertEqual(case_numbers([GENERAL_HEADER, BODY]),
                         [TNN_QA_CASE_NUMBER])

    def test_a_page_with_two_type_headers_is_not_filled(self):
        mixed = GENERAL_HEADER + "\n" + "第4屆第7次定期會業務質詢 55\n" + BODY
        self.assertIsNone(
            page_meeting_types([GENERAL_HEADER, mixed, GENERAL_HEADER])[1])
        self.assertEqual(case_numbers([GENERAL_HEADER, mixed, GENERAL_HEADER]),
                         [TNN_QA_CASE_NUMBER])


class RecordLabelTests(unittest.TestCase):
    def test_header_labels_the_pages_records(self):
        self.assertEqual(case_numbers([GENERAL_HEADER + "\n" + BODY]),
                         [GENERAL_LABEL])
        self.assertEqual(case_numbers(["866 第4屆第7次定期會市政總質詢\n" + BODY]),
                         [GENERAL_LABEL])
        self.assertEqual(case_numbers([" ".join(GENERAL_HEADER) + "\n" + BODY]),
                         [GENERAL_LABEL])
        self.assertEqual(case_numbers([REPORT_HEADER + "\n" + BODY]),
                         [REPORT_LABEL])

    def test_lines_without_a_type_leave_the_label_plain(self):
        for header in ("第4屆第7次定期會發言紀錄 3178",
                       "第4屆第7次定期會施政報告 12", "",
                       "我在第4屆第7次定期會市政總質詢 866 頁說過"):
            with self.subTest(header=header):
                self.assertEqual(case_numbers([header + "\n" + BODY]),
                                 [TNN_QA_CASE_NUMBER])

    def test_unpaired_question_gets_the_label(self):
        page = (GENERAL_HEADER + "\n"
                + "陳議員小明：請問警察局，派出所警力不足要如何補足？" + "\n"
                + "警察局林局長大華：本局持續查緝毒品，今年查獲毒品案件五十件，"
                  "將加強掃蕩。")
        records = proceedings_qa_records([page], PDF_URL)
        self.assertEqual(len(records), 1)
        self.assertIsNone(records[0]["outcome"])
        self.assertEqual(records[0]["case_number"], GENERAL_LABEL)

    def test_header_changes_only_the_case_number(self):
        plain = proceedings_qa_records([BODY], PDF_URL)
        typed = proceedings_qa_records([GENERAL_HEADER + "\n" + BODY], PDF_URL)
        self.assertEqual(len(plain), 1)
        self.assertEqual(len(typed), 1)
        self.assertEqual({**typed[0], "case_number": None},
                         {**plain[0], "case_number": None})


if __name__ == "__main__":
    unittest.main()
