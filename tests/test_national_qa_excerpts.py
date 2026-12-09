import unittest
import hashlib

from national.tao_qa import interpellation_qa_records, parse_exchanges
from national.txg_qa import pair_police_exchanges


URL = "https://www.tycc.gov.tw/upload/41/example.pdf"
ANSWER = "今年 1 月到 8 月，我們總共取締了 1,940 人，目前我們的唾液快篩存量還有 7 個半月，所以足夠的。"


class ExcerptTests(unittest.TestCase):
    def test_courtesy_separated_by_ideographic_comma(self):
        text = (
            "林議員志強問：大家好、午安、局長好、辛苦了，請問警察局勤務如何調整？\n"
            "廖警察局長答：" + ANSWER + "張市長答：跟大家報告。"
        )
        exchange, = parse_exchanges(text)
        self.assertEqual(exchange["question_excerpt"], "請問警察局勤務如何調整？")
        self.assertEqual(exchange["answer_excerpt"], ANSWER)

    def test_quoted_question_does_not_displace_preceding_question(self):
        paragraphs = [
            {"ordinal": 0, "speaker": "張議員碩芳", "content": "請問警察局目前交通事故如何處理？"},
            {"ordinal": 1, "speaker": "警察局局長", "content": "是，感謝議員。"},
            {"ordinal": 2, "speaker": "張議員碩芳", "content": "民眾說「為什麼？」這是大家的疑慮。"},
            {"ordinal": 3, "speaker": "警察局局長", "content": ANSWER},
        ]
        exchange, = pair_police_exchanges(paragraphs)
        self.assertEqual(exchange["question_excerpt"], paragraphs[0]["content"])

    def test_speaker_marker_after_comma_or_space(self):
        for separator in ("，", " "):
            with self.subTest(separator=separator):
                text = ("張議員碩芳問：請問警察局目前存量還有多久？\n"
                        "廖警察局長答：" + ANSWER.rstrip("。") + separator + "張市長答：跟大家報告。")
                exchange, = parse_exchanges(text)
                self.assertEqual(exchange["answer_excerpt"], (ANSWER.rstrip("。") + separator).strip())

    def test_original_taoyuan_opening_and_record_id(self):
        text = (
            "張議員碩芳問：謝謝主席，市長、副市長、我們各局處的局長還有現場在座的媒體記者們大家午安、大家好。"
            "本席這一次做市長施政總質詢，請問警察局如何處理交通問題？\n"
            "廖警察局長答：" + ANSWER + "張市長答：跟大家報告。"
        )
        exchange, = parse_exchanges(text)
        self.assertEqual(exchange["question_excerpt"],
                         "本席這一次做市長施政總質詢，請問警察局如何處理交通問題？")
        self.assertEqual(exchange["answer_excerpt"], ANSWER)
        record, = interpellation_qa_records(text, URL)
        self.assertEqual(record["external_id"],
                         "tao-gi-qa:" + hashlib.sha256(URL.encode("utf-8")).hexdigest() + ":0")

    def test_question_before_selected_answer_and_speaker_boundary(self):
        text = (
            "張議員碩芳問：謝謝主席，市長好，大家午安、大家好。"
            "本席這一次做市長施政總質詢。\n"
            "廖警察局長答：是，謝謝議員。\n"
            "再問：局長好，辛苦了，請問警察局唾液快篩存量還有多久？\n"
            "廖警察局長答：" + ANSWER + "張市長答：跟大家報告。"
        )
        exchange, = parse_exchanges(text)
        self.assertEqual(exchange["question_excerpt"], "請問警察局唾液快篩存量還有多久？")
        self.assertEqual(exchange["answer_excerpt"], ANSWER)
        record, = interpellation_qa_records(text, URL)
        self.assertTrue(record["external_id"].endswith(":0"))

    def test_courtesy_in_same_turn(self):
        text = (
            "林議員志強問：市長先請坐，一整個早上的。"
            "首先我先來請教我們警察局，局長好，辛苦了，請問治安狀況如何？\n"
            "廖警察局長答：" + ANSWER + "主席：接下來請下一位議員。"
        )
        exchange, = parse_exchanges(text)
        self.assertTrue(exchange["question_excerpt"].startswith("首先我先來請教我們警察局"))
        self.assertEqual(exchange["answer_excerpt"], ANSWER)

    def test_fallback_and_ordinary_prose_are_preserved(self):
        question = "請提供今年各項工作統計資料供本席參考。"
        answer = "這些數字警方表示：今年已經完成統計，請回答：相關資料會後提供給議員。"
        text = "張議員碩芳問：" + question + "\n廖警察局長答：" + answer
        exchange, = parse_exchanges(text)
        self.assertEqual(exchange["question_excerpt"], question)
        self.assertEqual(exchange["answer_excerpt"], answer)


    def test_police_qualified_title_marker_is_cut_whole(self):
        from national.qa_shared import _answer_body
        self.assertEqual(_answer_body("所以足夠的。廖警察局長答：好"), "所以足夠的。")
        self.assertEqual(_answer_body("所以足夠的。警察局長答：好"), "所以足夠的。")
        self.assertEqual(_answer_body("警方表示：會加強"), "警方表示：會加強")

if __name__ == "__main__":
    unittest.main()
