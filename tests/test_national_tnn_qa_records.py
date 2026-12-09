"""Tests for Tainan proceedings pages -> loader-ready council_qa records."""
import hashlib
import unittest

from national.tnn_qa import TNN_QA_CASE_NUMBER, proceedings_qa_records

URL = "https://www.tncc.gov.tw/download.asp?orcaid=TEST"
URL_HASH = hashlib.sha256(URL.encode("utf-8")).hexdigest()

PAGES = [
    "封面",
    "李議員宗翰：\n詐騙案件增加多少？\n警察局方局長仰寧：\n今年受理 1,200 件，較去年同期增加一成。",
    "王議員小明：派出所警力不足？\n警察局第一分局李分局長大明：會調整勤務並增加巡邏班次與警力。\n"
    "陳議員美華：再問。\n警察局方局長仰寧：會後提供完整書面資料與統計數據供參考。",
]


class ProceedingsQaRecordsTests(unittest.TestCase):
    def test_records_carry_page_links_and_exchange_fields(self):
        records = proceedings_qa_records(PAGES, URL, event_date="2026-05-20")
        self.assertEqual(len(records), 3)
        self.assertEqual(
            records[0],
            {
                "kind": "council_qa",
                "external_id": "tnn-qa:" + URL_HASH + ":2:0",
                "title": "李宗翰議員問警察局：詐騙案件增加多少？",
                "case_number": "臺南市議會議事錄",
                "event_date": "2026-05-20",
                "proposer": "李宗翰",
                "authority": "警察局方局長仰寧",
                "outcome": "今年受理 1,200 件，較去年同期增加一成。",
                "official_url": URL + "#page=2",
            },
        )
        self.assertTrue(records[1]["external_id"].endswith(":3:0"))
        self.assertTrue(records[2]["external_id"].endswith(":3:2"))
        self.assertTrue(records[1]["official_url"].endswith("#page=3"))
        self.assertTrue(records[2]["official_url"].endswith("#page=3"))
        self.assertEqual(records[1]["proposer"], "王小明")
        self.assertEqual(records[2]["proposer"], "陳美華")

    def test_event_date_defaults_to_none(self):
        records = proceedings_qa_records(PAGES, URL)
        self.assertEqual(len(records), 3)
        for record in records:
            self.assertIsNone(record["event_date"])

    def test_cross_page_exchange_is_not_joined(self):
        pages = ["張議員三：問題", "警察局方局長仰寧：答復內容將提供完整資料供參考。"]
        self.assertEqual(proceedings_qa_records(pages, URL), [])

    def test_thin_answer_yields_no_record(self):
        pages = ["張議員三：問題\n警察局方局長仰寧：是。"]
        self.assertEqual(proceedings_qa_records(pages, URL), [])

    def test_empty_pages_return_empty(self):
        self.assertEqual(proceedings_qa_records([], URL), [])

    def test_invalid_url_rejected(self):
        for bad in (
            "http://www.tncc.gov.tw/a.pdf",
            "https://example.com/a.pdf",
            URL + "#page=1",
            None,
        ):
            with self.subTest(url=bad):
                with self.assertRaises(ValueError):
                    proceedings_qa_records(PAGES, bad)

    def test_invalid_pages_rejected(self):
        for bad in ("text", None, ["ok", 3]):
            with self.subTest(pages=bad):
                with self.assertRaises(ValueError):
                    proceedings_qa_records(bad, URL)

    def test_invalid_event_date_rejected(self):
        for bad in ("2026-6-3", "2026-02-30", 20260520):
            with self.subTest(event_date=bad):
                with self.assertRaises(ValueError):
                    proceedings_qa_records(PAGES, URL, event_date=bad)

    def test_excerpts_stay_within_120_chars(self):
        pages = ["張議員三：" + "甲" * 300 + "\n警察局方局長仰寧：" + "乙" * 300]
        records = proceedings_qa_records(pages, URL)
        self.assertEqual(len(records), 1)
        question = records[0]["title"].split("議員問警察局：", 1)[1]
        self.assertLessEqual(len(question), 120)
        self.assertLessEqual(len(records[0]["outcome"]), 120)

    def test_case_number_constant(self):
        self.assertEqual(TNN_QA_CASE_NUMBER, "臺南市議會議事錄")


if __name__ == "__main__":
    unittest.main()
