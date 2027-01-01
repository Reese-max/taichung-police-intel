"""Tainan proceedings pages store one record per extra police topic raised."""
import unittest

from national.answer_audit import audit_record, tnn_document
from national.tnn_qa import proceedings_qa_records

URL = "https://www.tncc.gov.tw/warehouse/ORCA/r6.pdf"

PAGE = "\n".join([
    "時　間：中華民國114 年12 月01 日",
    "王議員小明：請問警察局，今年詐騙案件的攔阻金額是多少？",
    "警察局林局長大華：今年詐騙案件攔阻金額約三億元，較去年同期增加兩成，並持續與銀行合作。",
    "王議員小明：請問警察局，學校周邊違規停車要怎麼改善？",
    "警察局林局長大華：違規停車部分已規劃學校周邊專案取締，並增加拖吊車次。",
    "王議員小明：請問警察局，路口監視器故障多久可以修好？",
    "警察局林局長大華：監視器故障維修平均三天內完成，備料不足時會先以移動式設備替代。",
])

PAGE2 = "\n".join([
    "王議員小明：請問警察局，今年酒駕取締件數是多少？",
    "警察局林局長大華：今年酒駕取締件數約一千二百件，較去年同期減少一成，將持續加強稽查勤務。",
    "王議員小明：請問警察局，監視器汰換預算編了多少？",
    "警察局林局長大華：監視器汰換預算編列兩千萬元，預計分兩年完成。",
])


def question_part(record):
    return record["title"].split("議員問警察局：", 1)[1]


class TnnQaTopicsTests(unittest.TestCase):
    def test_three_topics_each_stored(self):
        pages = [PAGE]
        records = proceedings_qa_records(pages, URL)
        self.assertEqual(len(records), 3)
        self.assertTrue(records[0]["external_id"].endswith(":1:0"))
        self.assertTrue(records[1]["external_id"].endswith(":1:0:違停"))
        self.assertTrue(records[2]["external_id"].endswith(":1:0:監視器"))
        for record, word in zip(records, ("詐騙", "違規停車", "監視器")):
            self.assertIn(word, record["title"])
            self.assertIn(word, record["outcome"])
            self.assertEqual(record["event_date"], "2025-12-01")
            self.assertEqual(record["proposer"], "王小明")
            self.assertEqual(record["authority"], "警察局林局長大華")
            self.assertTrue(record["official_url"].endswith("#page=1"))
            self.assertEqual(
                audit_record(record, tnn_document(pages, 1)), [])

    def test_chair_handoff_keeps_same_three_ids(self):
        page = PAGE.replace(
            "警察局林局長大華：違規停車部分",
            "主席：請警察局長答復。\n警察局林局長大華：違規停車部分")
        records = proceedings_qa_records([page], URL)
        self.assertEqual(len(records), 3)
        self.assertTrue(records[0]["external_id"].endswith(":1:0"))
        self.assertTrue(records[1]["external_id"].endswith(":1:0:違停"))
        self.assertTrue(records[2]["external_id"].endswith(":1:0:監視器"))

    def test_other_bureau_question_not_stored(self):
        page = PAGE + "\n" + "\n".join([
            "王議員小明：請問交通局，行人號誌秒數能不能延長？",
            "交通局王局長大明：行人號誌秒數會再檢討，並於下個月完成調整作業。",
        ])
        records = proceedings_qa_records([page], URL)
        self.assertEqual(len(records), 3)
        for record in records:
            self.assertNotIn("行人", record["title"])
            self.assertNotIn("行人", record["outcome"] or "")

    def test_single_topic_gives_one_record(self):
        page = "\n".join([
            "時　間：中華民國114 年12 月01 日",
            "王議員小明：請問警察局，今年詐騙案件的攔阻金額是多少？",
            "警察局林局長大華：今年詐騙案件攔阻金額約三億元，較去年同期增加兩成，並持續與銀行合作。",
        ])
        records = proceedings_qa_records([page], URL)
        self.assertEqual(len(records), 1)
        self.assertTrue(records[0]["external_id"].endswith(":1:0"))

    def test_topic_not_repeated_on_next_page_same_sitting(self):
        records = proceedings_qa_records([PAGE, PAGE2], URL)
        page2 = [record for record in records
                 if record["official_url"].endswith("#page=2")]
        self.assertEqual(len(page2), 1)
        self.assertTrue(page2[0]["external_id"].endswith(":2:0"))
        self.assertFalse(
            any(record["external_id"].endswith(":2:0:監視器")
                for record in records))

    def test_topic_repeats_for_another_sitting(self):
        page2 = "時　間：中華民國114 年12 月03 日\n" + PAGE2
        records = proceedings_qa_records([PAGE, page2], URL)
        self.assertTrue(
            any(record["external_id"].endswith(":2:0:監視器")
                for record in records))

    def test_topic_repeats_for_another_councilor(self):
        page2 = PAGE2.replace("王議員小明", "李議員小華")
        records = proceedings_qa_records([PAGE, page2], URL)
        self.assertTrue(
            any(record["external_id"].endswith(":2:0:監視器")
                for record in records))

    def test_long_reply_still_capped_at_120(self):
        page = PAGE.replace(
            "監視器故障維修平均三天內完成，備料不足時會先以移動式設備替代。",
            "監視器故障維修平均三天內完成，備料不足時會先以移動式設備替代。"
            + "字" * 300)
        records = proceedings_qa_records([page], URL)
        for record in records:
            self.assertLessEqual(len(question_part(record)), 120)
            self.assertLessEqual(len(record["outcome"]), 120)

    def test_retracted_clean_and_ids_stable(self):
        retracted = []
        records = proceedings_qa_records([PAGE], URL, retracted=retracted)
        ids = [record["external_id"] for record in records]
        self.assertFalse(set(ids) & set(retracted))
        self.assertEqual(len(ids), len(set(ids)))
        again = proceedings_qa_records([PAGE], URL)
        self.assertEqual(
            ids, [record["external_id"] for record in again])


if __name__ == "__main__":
    unittest.main()
