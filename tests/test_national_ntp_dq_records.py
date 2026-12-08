"""Tests for turning New Taipei written-reply exchanges into loader records."""
import hashlib
import unittest

from national.ntp_dq import NTP_DQ_CASE_NUMBER, written_reply_qa_records

URL = "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/a.pdf"
URL_HASH = hashlib.sha256(URL.encode("utf-8")).hexdigest()

TEXT = (
    "110年7月30日劉議員哲彰書面質詢及答復\n"
    "質詢事項：請說明板橋區詐騙案件統計。\n"
    "答復內容：本局今年查獲詐騙集團12件。\n"
    "承辦局（處、會）：新北市政府警察局 刑事警察大隊\n"
    "質詢事項：請改善排水。\n"
    "答復內容：本局已完成清淤。\n"
    "承辦局（處、會）：新北市政府水利局\n"
    "質詢事項 ：請加強路口巡邏。\n"
    "答復內容：將增派警力巡守。\n"
    "承辦局(處、會)：新北市政府警察局\n"
)


class WrittenReplyQaRecordsTests(unittest.TestCase):
    def test_two_police_records_with_exact_fields(self):
        records = written_reply_qa_records(TEXT, URL, "劉哲彰", "2021-07-30")
        self.assertEqual(len(records), 2)
        self.assertEqual(
            records[0],
            {
                "kind": "council_qa",
                "external_id": "ntp-dq:" + URL_HASH + ":0",
                "title": "劉哲彰議員問警察局：請說明板橋區詐騙案件統計。",
                "case_number": NTP_DQ_CASE_NUMBER,
                "event_date": "2021-07-30",
                "proposer": "劉哲彰",
                "authority": "新北市政府警察局",
                "outcome": "本局今年查獲詐騙集團12件。",
                "official_url": URL,
            },
        )
        self.assertTrue(records[1]["external_id"].endswith(":1"))
        self.assertTrue(records[1]["title"].endswith("請加強路口巡邏。"))

    def test_missing_event_date_gives_none(self):
        records = written_reply_qa_records(TEXT, URL, "劉哲彰")
        self.assertEqual(len(records), 2)
        for record in records:
            self.assertIsNone(record["event_date"])

    def test_councilor_stripped(self):
        records = written_reply_qa_records(TEXT, URL, " 劉哲彰 ", "2021-07-30")
        for record in records:
            self.assertTrue(record["title"].startswith("劉哲彰議員問警察局："))
            self.assertEqual(record["proposer"], "劉哲彰")

    def test_empty_text_returns_empty(self):
        self.assertEqual(written_reply_qa_records("", URL, "劉哲彰"), [])

    def test_rejects_bad_arguments(self):
        for kwargs in (
            {"url": "http://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/a.pdf"},
            {"url": "https://www.ntp.gov.tw/Mam/BookAnnex/202108/a.pdf"},
            {"url": "https://ntpbook.ntp.gov.tw/Home/BookAnnex/202108/a.pdf"},
            {"url": URL + "#page=1"},
            {"url": None},
            {"text": None},
            {"councilor": "  "},
            {"councilor": None},
            {"event_date": "2021-02-30"},
            {"event_date": "2021/07/30"},
        ):
            args = {"text": TEXT, "url": URL, "councilor": "劉哲彰"}
            args.update(kwargs)
            with self.subTest(**kwargs):
                with self.assertRaises(ValueError):
                    written_reply_qa_records(
                        args["text"],
                        args["url"],
                        args["councilor"],
                        args.get("event_date"),
                    )

    def test_excerpts_capped_at_120(self):
        text = (
            "質詢事項：" + "問" * 300 + "\n"
            "答復內容：" + "答" * 300 + "\n"
            "承辦局（處、會）：新北市政府警察局\n"
        )
        records = written_reply_qa_records(text, URL, "劉哲彰")
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertLessEqual(len(record["outcome"]), 120)
        prefix = "劉哲彰議員問警察局："
        self.assertTrue(record["title"].startswith(prefix))
        self.assertLessEqual(len(record["title"][len(prefix):]), 120)


if __name__ == "__main__":
    unittest.main()
