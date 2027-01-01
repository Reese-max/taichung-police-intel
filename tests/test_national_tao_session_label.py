"""Dated Taoyuan daily-PDF Q&A records carry their regular session inside
case_number so the gateway's 上個會期 / 第N屆第N次定期會 filters find them."""
import unittest
from urllib.parse import quote

from national.tao_qa import (
    OLDER_VOLUME_SESSIONS,
    TAO_GI_QA_CASE_NUMBER,
    TAO_QA_CASE_NUMBER,
    VOLUME_SESSIONS,
    interpellation_qa_records,
    regular_session_on,
    report_qa_records,
)

REPORT_URL = ("https://www.tycc.gov.tw/upload/41/"
              "20260923000000第20次會議：警察局工作報告及說明.pdf")
GI_URL = ("https://www.tycc.gov.tw/upload/41/"
          "2026101915084497550第37次會議：市政總質詢.pdf")
EXTRA_URL = ("https://www.tycc.gov.tw/upload/41/"
             "20260923000000第1次臨時會：警察局工作報告及說明.pdf")

REPORT_LABEL = "第3屆第8次定期會 警察局工作報告及說明"
GI_LABEL = "第3屆第8次定期會 市政總質詢"

REPORT_TEXT = (
    "(二十)警察局（115 年 9 月 3 日）\n"
    "陳議員雅倫問：請問警察局，今年詐騙案件的攔阻金額是多少？\n"
    "廖警察局長答：今年詐騙案件攔阻金額約三億元，並持續與銀行合作。\n"
    "再問：請問警察局，學校周邊違規停車要怎麼改善？\n"
    "廖警察局長答：違規停車部分已規劃學校周邊專案取締，並增加拖吊車次。"
)

GI_TEXT = (
    "第37次會議：市政總質詢（115 年 9 月 30 日）\n"
    "陳議員雅倫問：請說明詐騙案件統計。\n"
    "廖警察局長答：今年詐騙案件較去年同期下降約兩成。"
)

# Question and reply on different topics never pair, so the question is
# stored on its own with outcome None.
UNPAIRED_TEXT = (
    "(二十)警察局（115 年 9 月 3 日）\n"
    "陳議員雅倫問：請問警察局，上下班時段交通壅塞怎麼改善？\n"
    "廖警察局長答：本局持續到社區辦理防詐宣導，今年已辦理二百場次。"
)

UNDATED_TEXT = (
    "陳議員雅倫問：請說明詐騙案件統計。\n"
    "廖警察局長答：今年詐騙案件較去年同期下降約兩成。"
)


class RegularSessionOnTests(unittest.TestCase):
    def test_session_table(self):
        cases = [
            ("2015-10-26", (1, 2)),
            ("2021-04-15", (2, 5)),
            ("2021-10-12", (2, 6)),
            ("2022-08-30", (2, 8)),
            ("2023-03-22", (3, 1)),
            ("2024-10-16", (3, 4)),
            ("2025-05-07", (3, 5)),
            ("2026-09-03", (3, 8)),
            ("2026-12-24", (3, 8)),
            ("2026-12-25", None),
            ("2027-01-15", None),
            ("2027-04-15", (4, 1)),
        ]
        for event_date, expected in cases:
            with self.subTest(event_date=event_date):
                self.assertEqual(regular_session_on(event_date), expected)

    def test_invalid_inputs_return_none(self):
        for event_date in (None, "", 0, 20260903, ["2026-09-03"],
                           "2014-10-15", "2026-01-15", "2026-02-15",
                           "2026-12-31", "2026-02-30", "2026-9-3"):
            with self.subTest(event_date=event_date):
                self.assertIsNone(regular_session_on(event_date))

    def test_matches_every_stored_volume_year(self):
        sessions = dict(OLDER_VOLUME_SESSIONS)
        sessions.update(VOLUME_SESSIONS)
        for (term, session), year in sessions.items():
            month = "04" if session % 2 == 1 else "10"
            with self.subTest(term=term, session=session, year=year):
                self.assertEqual(
                    regular_session_on(f"{year}-{month}-15"),
                    (term, session))


class SessionLabelTests(unittest.TestCase):
    def test_report_records_carry_the_session_label(self):
        records = report_qa_records(REPORT_TEXT, REPORT_URL)
        self.assertGreaterEqual(len(records), 2)
        for record in records:
            self.assertEqual(record["case_number"], REPORT_LABEL)

    def test_interpellation_records_carry_the_session_label(self):
        records = interpellation_qa_records(GI_TEXT, GI_URL)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["case_number"], GI_LABEL)

    def test_unpaired_questions_carry_the_session_label(self):
        for parse, expected in ((report_qa_records, REPORT_LABEL),
                                (interpellation_qa_records, GI_LABEL)):
            with self.subTest(parse=parse.__name__):
                records = parse(UNPAIRED_TEXT, REPORT_URL)
                self.assertEqual(len(records), 1)
                self.assertIsNone(records[0]["outcome"])
                self.assertEqual(records[0]["case_number"], expected)

    def test_undated_text_keeps_the_plain_label(self):
        for parse, expected in ((report_qa_records, TAO_QA_CASE_NUMBER),
                                (interpellation_qa_records,
                                 TAO_GI_QA_CASE_NUMBER)):
            with self.subTest(parse=parse.__name__):
                records = parse(UNDATED_TEXT, REPORT_URL)
                self.assertEqual(len(records), 1)
                self.assertIsNone(records[0]["event_date"])
                self.assertEqual(records[0]["case_number"], expected)

    def test_extra_session_url_keeps_the_plain_label(self):
        encoded_url = ("https://www.tycc.gov.tw" + quote(
            "/upload/41/20260923000000第1次臨時會：警察局工作報告及說明.pdf"))
        for url in (EXTRA_URL, encoded_url):
            with self.subTest(url=url):
                records = report_qa_records(REPORT_TEXT, url)
                self.assertGreaterEqual(len(records), 1)
                for record in records:
                    self.assertEqual(record["case_number"],
                                     TAO_QA_CASE_NUMBER)


if __name__ == "__main__":
    unittest.main()
