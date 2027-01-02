"""A stored police reply ends at the next speaker label, and a councilor's
request for written material is not stored as a police promise."""
import unittest

from national.qa_shared import _answer_body, promise_match
from national.ntp_record import record_qa_records
from national.tao_qa import interpellation_qa_records
from national.tnn_qa import proceedings_qa_records
from national.tpe_oral import oral_qa_records
from national.txg_qa import (exchange_records, pair_police_exchanges,
                             topic_exchanges)

REPLY = "本局會加強校園周邊巡邏並增加見警率，謝謝議員。"

MEETING = {
    "proceedings_id": "0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f",
    "date": "2026-08-31",
    "session_display": "第4屆第9次定期會",
    "meeting_type": "業務質詢",
}
GI_URL = ("https://www.tycc.gov.tw/upload/41/"
          "2026101915084497550第37次會議：市政總質詢.pdf")
TNN_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r6.pdf"

G1 = "1fe86a82-deb8-4e2d-8cdd-b666262d4def"
REC_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
           "?cBookAgendaID=" + G1)
NTP_MEETING = {"agenda_id": G1, "session_label": "第4屆第8次定期會",
               "title": "115-09-16三市政總質詢市政總質詢摘要紀錄會議紀錄影音紀錄",
               "event_date": "2026-09-16", "url": REC_URL}

TPE_MEETING = {"date": "2026-08-14", "session": "第14屆第08次定期大會",
               "name": "警政衛生部門質詢第13組"}
TPE_URL = ("https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx"
           "?FileName=14108警部門13-1.pdf&FilePath=pdf/&FileGrpKind=3")

PROMISE = "各分局的詳細數字我們會後提供給議員。"
LONG_REPLY = (
    "南屯區今年1月到7月640件，去年同期1,390件，下降約54%，"
    "本局持續加強打詐宣導與攔阻，各里設置宣導據點並深入社區說明，"
    "攔阻成效逐月提升，民眾通報案件亦持續增加，整體防治工作均依計畫推動，"
    "下半年並持續檢討精進各項作為，向議員及市民展現打詐決心與成效，"
    "並按月向各分局通報最新案例手法與宣導重點。"
    + PROMISE)


def para(ordinal, speaker, content):
    return {"ordinal": ordinal, "speaker": speaker, "content": content}


def transcript_page(body):
    return ('<html><body><h6>第4屆第8次定期會會議紀錄</h6>'
            '<table id="table_AVRec">' + body + '</table></body></html>')


def turn(label, text):
    return ('<tr><td style="white-space: nowrap;" valign="top">' + label
            + '：</td><td data-voxel-avrecb="ParaDesc">' + text + '</td></tr>')


def has_promise(records):
    return any(record["external_id"].rsplit(":", 1)[-1] in ("承諾", "承諾2")
               for record in records)


class AnswerBoundaryTests(unittest.TestCase):
    def test_reply_ends_at_each_label_form(self):
        labels = (
            "蔡議員筱薇：下一題",
            "蔡 議 員 筱 薇 ：下一題",
            "蔡議員筱\n薇：下一題",
            "蔡筱薇議員：下一題",
            "歐陽議員小蓮：下一題",
            "黃議員婉如問：下一題",
            "陳議員雅倫再問:下一題",
            "主席（邱議長莉莉）：請發言",
            "主席(陳議員重文)：請發言",
            "再問：下一題",
        )
        for label in labels:
            with self.subTest(label=label):
                self.assertEqual(_answer_body(REPLY + label), REPLY)

    def test_prose_is_not_a_label(self):
        for text in (
                "剛才議員提到：這個路口要改善，本局會辦理。",
                "本局報告。請議員說明：是哪一個路口？",
                "民眾反映。李議員指出：燈號太短，本局會檢討。",
                "警方表示：會加強",
                "像林議員國春：這樣的問法本局也會說明。"):
            with self.subTest(text=text):
                self.assertEqual(_answer_body(text), text)


class PromiseCouncilWordsTests(unittest.TestCase):
    def test_councilor_request_is_not_a_promise(self):
        for text in ("請你會後提供書面資料給本席。", "會後提供給我。"):
            with self.subTest(text=text):
                self.assertIsNone(promise_match(text))

    def test_police_promise_still_matches(self):
        for text in ("我會請分局長會後向議員說明。",
                     "會後提供給議員。",
                     "會後提供給我們的議員。"):
            with self.subTest(text=text):
                self.assertIsNotNone(promise_match(text))

    def test_later_sentence_still_matches(self):
        text = "請您會後提供給本席。數據會後補充給議員。"
        found = promise_match(text)
        self.assertIsNotNone(found)
        self.assertEqual(text[found[0]:found[1]], "會後補充")


class TnnBoundaryTests(unittest.TestCase):
    def test_reply_ends_before_next_councilor_label(self):
        pages = ["\n".join([
            "時　間：中華民國114 年12 月01 日",
            "王議員小明：請問警察局，校園周邊見警率能否提升？",
            "警察局林局長大華：" + REPLY
            + "蔡議員筱薇：局長，請你會後提供書面資料給本席。",
        ])]
        records = proceedings_qa_records(pages, TNN_URL)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertNotIn("蔡議員", record["outcome"])
        self.assertNotIn("本席", record["outcome"])
        self.assertEqual(record["outcome"], REPLY)
        self.assertEqual(record["proposer"], "王小明")
        self.assertFalse(has_promise(records))


class TaoBoundaryTests(unittest.TestCase):
    def test_reply_ends_before_councilor_label_after_comma(self):
        text = (
            "市政總質詢（115 年 10 月 19 日）\n"
            "陳議員雅倫問：請問警察局，校園周邊見警率能否提升？\n"
            "廖警察局長答：" + REPLY.rstrip("。")
            + "，黃議員婉如問：請會後提供書面資料給本席。")
        records = interpellation_qa_records(text, GI_URL)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertNotIn("黃議員", record["outcome"] or "")
        self.assertNotIn("本席", record["outcome"] or "")
        self.assertEqual(record["proposer"], "陳雅倫")
        self.assertFalse(has_promise(records))


class NtpBoundaryTests(unittest.TestCase):
    def test_reply_ends_before_midline_chair_label(self):
        page = transcript_page(
            "<tr><td>出席</td><td>警察局局長方仰寧</td></tr>"
            + turn("林議員國春", "請問警察局校園周邊見警率能否提升？")
            + turn("方局長仰寧", REPLY + "主席（陳議員重文）：請發言。"))
        records = record_qa_records(NTP_MEETING, page)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["outcome"], REPLY)
        self.assertNotIn("主席", records[0]["outcome"])


class TpeBoundaryTests(unittest.TestCase):
    def test_reply_ends_before_midline_chair_label(self):
        text = ("質詢日期：中華民國 115年 8月 14日 \n"
                "許議員淑華： \n  請問警察局校園周邊見警率能否提升？ \n"
                "警察局林局長炎田： \n  " + REPLY
                + "主席（邱議長莉莉）：請發言。\n")
        records = oral_qa_records(
            TPE_MEETING,
            [{"url": TPE_URL, "key": "14108警部門13-1", "text": text}])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["outcome"], REPLY)
        self.assertNotIn("主席", records[0]["outcome"])


class TxgPromiseBoundaryTests(unittest.TestCase):
    def test_long_reply_promise_past_120(self):
        paragraphs = [
            para(0, "何議員文海", "請問警察局詐騙案件數量與趨勢為何？"),
            para(1, "警察局局長", LONG_REPLY),
        ]
        records = exchange_records(
            MEETING,
            pair_police_exchanges(paragraphs) + topic_exchanges(paragraphs))
        self.assertEqual(len(records), 2)
        self.assertTrue(records[1]["external_id"].endswith(":承諾"))
        self.assertEqual(records[1]["outcome"], PROMISE)


if __name__ == "__main__":
    unittest.main()
