import unittest

from national.answer_audit import audit_record, tnn_document
from national.tnn_qa import following_text, proceedings_qa_records


URL = "https://www.tncc.gov.tw/warehouse/ORCA/r6.pdf"
HEADER = "臺南市議會第4屆第6次定期會議事錄"
DATE = "時　間：中華民國114 年12 月01 日"
QUESTION = "王議員小明：請問警察局，派出所警力不足要怎麼補？"
LABEL = "警察局林局長大華："
START = "謝謝議員關心，有關派出所警力缺額，本局目前"
END = "已向警政署爭取分發五十名新進員警，明年六月前補足。"


def page(body, number):
    return f"{HEADER}\n{number}\n{body}\n{HEADER}\n{number}"


class PageBreakTests(unittest.TestCase):
    def records(self, pages, retracted=None):
        return proceedings_qa_records(pages, URL, retracted=retracted)

    def test_reply_continuation_and_audit(self):
        pages = [page(f"{DATE}\n{QUESTION}\n{LABEL}{START}", 2744),
                 page(f"{END}\n李議員小華：下一題。", 2745)]
        records = self.records(pages)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["outcome"], START + END)
        self.assertTrue(record["external_id"].endswith(":1:0"))
        self.assertTrue(record["official_url"].endswith("#page=1"))
        self.assertEqual(record["event_date"], "2025-12-01")
        self.assertEqual(audit_record(record, tnn_document(pages, 1)), [])

    def test_label_only_and_complete_reply(self):
        pages = [page(f"{QUESTION}\n{LABEL}", 2744), page(END, 2745)]
        self.assertEqual(self.records(pages)[0]["outcome"], END)
        complete = "有關派出所警力不足，本局將增加員警編制並持續補足。"
        pages = [page(f"{QUESTION}\n{LABEL}{complete}", 2744),
                 page("第五組質詢議員名單", 2745)]
        self.assertEqual(self.records(pages)[0]["outcome"], complete)

    def test_distinct_page_end_question_and_audit(self):
        first = ("王議員小明：請問警察局酒駕案件要如何取締？\n"
                 "警察局林局長大華：本局將加強酒駕稽查，保障民眾交通安全。\n"
                 "王議員小明：請問警察局警察宿舍何時可以整建？")
        reply = "本局警察宿舍整建計畫已經編列預算，預計明年完工。"
        pages = [page(f"{DATE}\n{first}", 2744), page(LABEL + reply, 2745)]
        records = self.records(pages)
        self.assertEqual(len(records), 2)
        for record, index, topic in zip(records, (0, 2), ("酒駕", "宿舍")):
            self.assertTrue(record["external_id"].endswith(f":1:{index}"))
            self.assertIn(topic, record["title"])
            self.assertIn(topic, record["outcome"])
            self.assertEqual(record["event_date"], "2025-12-01")
            self.assertEqual(audit_record(record, tnn_document(pages, 1)), [])

    def test_continued_question_and_short_chair(self):
        pages = [page("王議員小明：請問警察局，派出所警力不足", 2744),
                 page("要怎麼補？\n主席：請警察局長答復。\n" + LABEL + END, 2745)]
        records = self.records(pages)
        self.assertEqual(len(records), 1)
        self.assertIn("警力不足要怎麼補？", records[0]["title"])
        self.assertEqual(records[0]["outcome"], END)

    def test_blocked_cross_page_pairings(self):
        for intervening in ("李議員小華：下一題。", "消防局李局長大明：請說明。",
                            "時　間：中華民國114 年12 月03 日",
                            "主席：" + "請" * 41):
            with self.subTest(intervening=intervening):
                pages = [page(QUESTION, 2744), page(intervening + "\n" + LABEL + END, 2745)]
                self.assertFalse(any(r["official_url"].endswith("#page=1")
                                     for r in self.records(pages)))
        pages = [page("王議員小明：好，謝謝局長。", 2744), page(LABEL + END, 2745)]
        self.assertEqual(self.records(pages), [])
        pages = [page(QUESTION, 2744)] + [page("", n) for n in range(2745, 2748)]
        pages.append(page(LABEL + END, 2748))
        self.assertEqual(self.records(pages), [])
        self.assertNotIn(LABEL, following_text(pages, 1))

    def test_topic_mismatch_retracted(self):
        pages = [page(QUESTION, 2744), page(
            LABEL + "本局加強毒品查緝及毒品防制，持續守護社區安全。", 2745)]
        retracted = []
        records = self.records(pages, retracted)
        self.assertEqual(len(records), 1)
        self.assertIsNone(records[0]["outcome"])
        self.assertEqual(retracted, [])


if __name__ == "__main__":
    unittest.main()
