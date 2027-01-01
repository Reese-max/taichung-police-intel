"""One Taoyuan questioning stores one council_qa record per extra police topic."""
import unittest

from national.tao_qa import (
    TAO_GI_QA_CASE_NUMBER,
    TAO_QA_CASE_NUMBER,
    interpellation_qa_records,
    parse_exchanges,
    report_qa_records,
    volume_qa_records,
)

URL = "https://www.tycc.gov.tw/upload/41/20260923000000第20次會議：警察局工作報告及說明.pdf"
GI_URL = "https://www.tycc.gov.tw/upload/41/2026101915084497550第37次會議：市政總質詢.pdf"
VOL_URL = "https://www.tycc.gov.tw/upload/44/2024022314151093909壹、第3屆第1次定期會.pdf"

TEXT = (
    "(二十)警察局（115 年 9 月 3 日）\n"
    "陳議員雅倫問：請問警察局，今年詐騙案件的攔阻金額是多少？\n"
    "廖警察局長答：今年詐騙案件攔阻金額約三億元，較去年同期增加兩成，並持續與銀行合作。\n"
    "再問：請問警察局，學校周邊違規停車要怎麼改善？\n"
    "廖警察局長答：違規停車部分已規劃學校周邊專案取締，並增加拖吊車次。\n"
    "再問：請問警察局，路口監視器故障多久可以修好？\n"
    "廖警察局長答：監視器故障維修平均三天內完成，備料不足時會先以移動式設備替代。"
)


def question_part(record):
    return record["title"].split("議員問警察局：", 1)[1]


class ReportTopicRecordsTests(unittest.TestCase):
    def test_extra_topics_get_own_records(self):
        records = report_qa_records(TEXT, URL)
        self.assertEqual(len(records), 3)
        ids = [record["external_id"] for record in records]
        self.assertTrue(ids[0].endswith(":0"))
        self.assertTrue(ids[1].endswith(":0:違停"))
        self.assertTrue(ids[2].endswith(":0:監視器"))
        self.assertIn("詐騙", records[0]["title"])
        self.assertIn("詐騙", records[0]["outcome"])
        self.assertIn("違規停車", records[1]["title"])
        self.assertIn("違規停車", records[1]["outcome"])
        self.assertIn("監視器", records[2]["title"])
        self.assertIn("監視器", records[2]["outcome"])
        for record in records:
            self.assertEqual(record["kind"], "council_qa")
            self.assertEqual(record["case_number"],
                             "第3屆第8次定期會 " + TAO_QA_CASE_NUMBER)
            self.assertEqual(record["event_date"], "2026-09-03")
            self.assertEqual(record["proposer"], "陳雅倫")
            self.assertEqual(record["authority"], "廖警察局長")
            self.assertEqual(record["official_url"], URL)

    def test_topic_excerpts_capped_at_120(self):
        long_reply = TEXT.replace(
            "監視器故障維修平均三天內完成，備料不足時會先以移動式設備替代。",
            "監視器" + "答" * 300,
        )
        for records in (report_qa_records(TEXT, URL),
                        report_qa_records(long_reply, URL)):
            for record in records:
                self.assertLessEqual(len(question_part(record)), 120)
                self.assertLessEqual(len(record["outcome"]), 120)

    def test_single_topic_yields_one_record(self):
        records = report_qa_records(
            "(二十)警察局（115 年 9 月 3 日）\n"
            "陳議員雅倫問：請問警察局，今年詐騙案件的攔阻金額是多少？\n"
            "廖警察局長答：今年詐騙案件攔阻金額約三億元，較去年同期增加兩成，並持續與銀行合作。",
            URL,
        )
        self.assertEqual(len(records), 1)
        self.assertTrue(records[0]["external_id"].endswith(":0"))

    def test_topic_ids_never_retracted(self):
        for records_for in (
                lambda retracted: report_qa_records(TEXT, URL, retracted),
                lambda retracted: interpellation_qa_records(
                    TEXT, GI_URL, retracted)):
            retracted = []
            records = records_for(retracted)
            found = {record["external_id"] for record in records}
            self.assertFalse(found & set(retracted))

    def test_ids_unique_and_stable_across_parses(self):
        first = [record["external_id"] for record in report_qa_records(TEXT, URL)]
        second = [record["external_id"] for record in report_qa_records(TEXT, URL)]
        self.assertEqual(first, second)
        self.assertEqual(len(first), len(set(first)))

    def test_parse_exchanges_still_one_exchange(self):
        self.assertEqual(len(parse_exchanges(TEXT)), 1)

    def test_line_split_topic_word_still_found(self):
        text = TEXT.replace(
            "路口監視器故障多久可以修好？", "路口監視\n器故障多久可以修好？"
        ).replace(
            "監視器故障維修平均三天內完成", "監視\n器故障維修平均三天內完成"
        )
        records = report_qa_records(text, URL)
        self.assertEqual(len(records), 3)
        self.assertTrue(records[2]["external_id"].endswith(":0:監視器"))
        self.assertIn("監視器", records[2]["title"])
        self.assertIn("監視器", records[2]["outcome"])


class InterpellationTopicRecordsTests(unittest.TestCase):
    def test_same_topics_with_gi_prefix(self):
        records = interpellation_qa_records(TEXT, GI_URL)
        self.assertEqual(len(records), 3)
        ids = [record["external_id"] for record in records]
        self.assertTrue(all(external_id.startswith("tao-gi-qa:")
                            for external_id in ids))
        self.assertTrue(ids[0].endswith(":0"))
        self.assertTrue(ids[1].endswith(":0:違停"))
        self.assertTrue(ids[2].endswith(":0:監視器"))
        self.assertIn("違規停車", records[1]["outcome"])
        self.assertIn("監視器", records[2]["outcome"])
        for record in records:
            self.assertEqual(record["case_number"],
                             "第3屆第8次定期會 " + TAO_GI_QA_CASE_NUMBER)
            self.assertEqual(record["official_url"], GI_URL)

    def test_other_bureau_followup_yields_no_record(self):
        text = TEXT + "\n" + (
            "再問：請問交通局，行人號誌秒數能不能延長？\n"
            "陳交通局長答：行人號誌秒數會再檢討，並於下個月完成調整作業。"
        )
        records = interpellation_qa_records(text, GI_URL)
        self.assertEqual(len(records), 3)
        for record in records:
            self.assertNotIn("行人", record["title"])
            self.assertNotIn("行人", record["outcome"])
            self.assertNotEqual(record["authority"], "陳交通局長")


class VolumeTopicRecordsTests(unittest.TestCase):
    def test_topic_record_uses_reply_page(self):
        pages = [
            "（三）警察局（112年5月3日）\n"
            "陳議員雅倫問：請問警察局，今年詐騙案件的攔阻金額是多少？\n"
            "廖警察局長答：今年詐騙案件攔阻金額約三億元，較去年同期增加兩成，並持續與銀行合作。",
            "再問：請問警察局，學校周邊違規停車要怎麼改善？\n"
            "廖警察局長答：違規停車部分已規劃學校周邊專案取締，並增加拖吊車次。",
        ]
        records = volume_qa_records(pages, VOL_URL, 3, 1)
        self.assertEqual(len(records), 2)
        self.assertTrue(records[0]["external_id"].endswith(":0"))
        self.assertTrue(records[0]["official_url"].endswith("#page=1"))
        topic = records[1]
        self.assertTrue(topic["external_id"].endswith(":0:違停"))
        self.assertEqual(topic["event_date"], "2023-05-03")
        self.assertTrue(topic["official_url"].endswith("#page=2"))
        self.assertEqual(topic["case_number"], "議事錄 第3屆第1次定期會")
        self.assertIn("違規停車", topic["title"])
        self.assertIn("違規停車", topic["outcome"])


if __name__ == "__main__":
    unittest.main()
