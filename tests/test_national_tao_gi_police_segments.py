"""市政總質詢: police answers stay records when other bureaus answer too."""
import hashlib
import unittest

from national.tao_qa import (
    interpellation_qa_records,
    parse_exchanges,
    report_qa_records,
)

URL = "https://www.tycc.gov.tw/upload/41/x.pdf"
PREFIX = "tao-gi-qa:" + hashlib.sha256(URL.encode("utf-8")).hexdigest() + ":"
HEADER = "第37次會議：市政總質詢（115 年 9 月 30 日）\n"

TRAFFIC_ANSWER = (
    "路口號誌時制已依尖峰與離峰車流量重新檢討，預計分三階段調整全市"
    "一百二十處路口，並納入智慧號誌控制系統以縮短用路人等候時間，"
    "相關期程、經費與路段清單會後提供議員參考並持續滾動修正。"
)
DRUNK_ANSWER = "今年酒駕取締共一千二百件，較去年增加一成。"
FRAUD_ANSWER = "詐騙案件今年較去年同期下降約兩成，持續加強攔阻。"

TEXT = (
    HEADER
    + "李議員家興問：請問交通局長，路口號誌何時調整？\n"
    + "陳交通局長答：" + TRAFFIC_ANSWER + "\n"
    + "再問：請問警察局，酒駕取締件數是多少？\n"
    + "廖警察局長答：" + DRUNK_ANSWER + "\n"
    + "再問：市長，社會住宅進度如何？\n"
    + "張市長答：社會住宅今年完工三處，其他工程持續趕工中。\n"
    + "再問：請問警察局詐騙案件有沒有下降？\n"
    + "張市長答：這個部分請警察局長說明。\n"
    + "廖警察局長答：" + FRAUD_ANSWER + "\n"
)


class PoliceSegmentsTests(unittest.TestCase):
    def test_two_police_records_with_exact_fields(self):
        records = interpellation_qa_records(TEXT, URL)
        self.assertEqual(len(records), 2)
        self.assertEqual(records[0]["external_id"], PREFIX + "2")
        self.assertEqual(records[1]["external_id"], PREFIX + "6")
        self.assertEqual(
            records[0]["title"],
            "李家興議員問警察局：請問警察局，酒駕取締件數是多少？",
        )
        self.assertEqual(
            records[1]["title"],
            "李家興議員問警察局：請問警察局詐騙案件有沒有下降？",
        )
        self.assertEqual(records[0]["outcome"], DRUNK_ANSWER)
        self.assertEqual(records[1]["outcome"], FRAUD_ANSWER)
        for record in records:
            self.assertEqual(record["authority"], "廖警察局長")
            self.assertEqual(record["event_date"], "2026-09-30")

    def test_no_other_bureau_words_leak_into_records(self):
        for record in interpellation_qa_records(TEXT, URL):
            for value in (record["title"], record["outcome"]):
                for leaked in ("張市長", "社會住宅", "號誌"):
                    self.assertNotIn(leaked, value)

    def test_retracted_covers_moved_and_dropped_question_indexes(self):
        retracted = []
        interpellation_qa_records(TEXT, URL, retracted=retracted)
        self.assertEqual(
            retracted, [PREFIX + "0", PREFIX + "4", PREFIX + "5"]
        )

    def test_non_police_run_retracts_the_question_index(self):
        text = (
            HEADER
            + "李議員家興問：請問交通局長，路口號誌何時調整？\n"
            + "陳交通局長答：" + TRAFFIC_ANSWER + "\n"
        )
        retracted = []
        self.assertEqual(
            interpellation_qa_records(text, URL, retracted=retracted), []
        )
        self.assertEqual(retracted, [PREFIX + "0"])

    def test_single_police_pair_keeps_index_zero_and_retracts_nothing(self):
        text = (
            HEADER
            + "李議員家興問：請問警察局，酒駕取締件數是多少？\n"
            + "廖警察局長答：" + DRUNK_ANSWER + "\n"
        )
        retracted = []
        records = interpellation_qa_records(text, URL, retracted=retracted)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["external_id"], PREFIX + "0")
        self.assertEqual(retracted, [])

    def test_report_records_still_follow_parse_exchanges(self):
        exchanges = parse_exchanges(TEXT)
        records = report_qa_records(TEXT, URL)
        # The run's 酒駕 and 詐騙 replies are stored as extra-topic records
        # after the main records, so records = main exchanges + 2.
        self.assertEqual(len(records), len(exchanges) + 2)
        for exchange, record in zip(exchanges, records):
            self.assertEqual(
                record["external_id"],
                "tao-qa:"
                + hashlib.sha256(URL.encode("utf-8")).hexdigest()
                + ":"
                + str(exchange["turn_index"]),
            )
        self.assertTrue(records[1]["external_id"].endswith(":0:酒駕"))
        self.assertTrue(records[2]["external_id"].endswith(":0:詐騙"))


if __name__ == "__main__":
    unittest.main()
