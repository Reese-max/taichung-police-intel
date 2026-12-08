import unittest

from national.tcc_dq import GAZ_BASE, dq_qa_record

ROW = {
    "num": 1,
    "date": "2026-05-20",
    "dept_text": "警政衛生 第14屆第5次定期大會",
    "session": "第14屆第5次定期大會",
    "is_police_dept": True,
    "title": "有關分局執行搜索程序案",
    "viewer_path": None,
    "summary": "",
    "councilor": "王小明",
}
URL = GAZ_BASE + "/pdf/docReply.html?rid=26058"
REPLY = {
    "reply_date": "2026-06-02",
    "doc_number": "府授警行字第1153012345號",
    "is_police": True,
    "excerpt": "有關分局搜索案，復如說明。 一、已依法辦理。",
}


class DqQaRecordTest(unittest.TestCase):
    def test_full_record(self):
        self.assertEqual(
            dq_qa_record(dict(ROW), URL, dict(REPLY)),
            {
                "kind": "council_qa",
                "external_id": "tpe-dq-qa:26058",
                "title": "王小明議員問警察局：有關分局執行搜索程序案",
                "case_number": "書面質詢 第14屆第5次定期大會",
                "event_date": "2026-05-20",
                "proposer": "王小明",
                "authority": "臺北市政府警察局",
                "outcome": "有關分局搜索案，復如說明。 一、已依法辦理。",
                "official_url": URL,
            },
        )

    def test_excerpt_truncation(self):
        record = dq_qa_record(
            dict(ROW, title="字" * 200),
            URL,
            dict(REPLY, excerpt="答" * 200),
        )
        self.assertEqual(len(record["title"].split("：", 1)[1]), 120)
        self.assertTrue(record["title"].endswith("…"))
        self.assertEqual(len(record["outcome"]), 120)

    def test_returns_none(self):
        self.assertIsNone(
            dq_qa_record(dict(ROW, is_police_dept=False), URL, dict(REPLY))
        )
        self.assertIsNone(
            dq_qa_record(dict(ROW), URL, dict(REPLY, is_police=False))
        )
        self.assertIsNone(
            dq_qa_record(dict(ROW), URL, dict(REPLY, excerpt=None))
        )
        self.assertIsNone(
            dq_qa_record(dict(ROW), URL, dict(REPLY, excerpt="  "))
        )
        self.assertIsNone(
            dq_qa_record(dict(ROW, councilor=""), URL, dict(REPLY))
        )
        self.assertIsNone(dq_qa_record(dict(ROW, title="  "), URL, dict(REPLY)))

    def test_event_date_fallback(self):
        record = dq_qa_record(dict(ROW, date=None), URL, dict(REPLY))
        self.assertEqual(record["event_date"], "2026-06-02")
        record = dq_qa_record(
            dict(ROW, date=None), URL, dict(REPLY, reply_date=None)
        )
        self.assertIsNone(record["event_date"])

    def test_case_number_without_session(self):
        record = dq_qa_record(dict(ROW, session=None), URL, dict(REPLY))
        self.assertEqual(record["case_number"], "書面質詢")

    def test_bad_reply_url_raises(self):
        for url in (
            GAZ_BASE + "/pdf/docReply.html?rid=12a",
            GAZ_BASE + "/pdf/docReply.html?rid=",
            "http://gaz.tcc.gov.tw/pdf/docReply.html?rid=1",
            "https://example.com/pdf/docReply.html?rid=1",
            None,
        ):
            with self.subTest(url=url):
                with self.assertRaises(ValueError):
                    dq_qa_record(dict(ROW), url, dict(REPLY))

    def test_bad_inputs_raise(self):
        with self.assertRaises(ValueError):
            dq_qa_record(None, URL, dict(REPLY))
        with self.assertRaises(ValueError):
            dq_qa_record(dict(ROW), URL, [])


if __name__ == "__main__":
    unittest.main()
