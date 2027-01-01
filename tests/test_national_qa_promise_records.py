"""A police promise to report back is stored as its own council_qa record."""
import unittest

from national.answer_audit import audit_record, tnn_document
from national.ntp_record import record_qa_records
from national.qa_shared import promise_match
from national.tao_qa import (interpellation_qa_records, report_qa_records,
                             volume_qa_records)
from national.tnn_qa import proceedings_qa_records
from national.tpe_oral import oral_qa_records
from national.txg_qa import (exchange_records, pair_police_exchanges,
                             topic_exchanges)

MEETING = {
    "proceedings_id": "0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f",
    "date": "2026-08-31",
    "session_display": "第4屆第9次定期會",
    "meeting_type": "業務質詢",
}

TAO_URL = ("https://www.tycc.gov.tw/upload/41/"
           "20260923000000第20次會議：警察局工作報告及說明.pdf")
GI_URL = ("https://www.tycc.gov.tw/upload/41/"
          "2026101915084497550第37次會議：市政總質詢.pdf")
VOL_URL = ("https://www.tycc.gov.tw/upload/44/"
           "2024022314151093909壹、第3屆第1次定期會.pdf")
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
# Padding long enough to push the promise past the 120-char excerpt, with no
# promise wording of its own.
LONG_REPLY = (
    "南屯區今年1月到7月640件，去年同期1,390件，下降約54%，"
    "本局持續加強打詐宣導與攔阻，各里設置宣導據點並深入社區說明，"
    "攔阻成效逐月提升，民眾通報案件亦持續增加，整體防治工作均依計畫推動，"
    "下半年並持續檢討精進各項作為，向議員及市民展現打詐決心與成效，"
    "並按月向各分局通報最新案例手法與宣導重點。"
    + PROMISE)
LONG_REPLY2 = (
    "本局各項勤務均依年度計畫推動，各里巡邏路線定期檢討更新，"
    "校園周邊見警率持續提升，民眾反映事項均逐一登錄列管，"
    "各分駐所勤務編配亦按月檢討，整體執行進度符合預期目標，"
    "並按月向各單位通報最新案例與防制作為，"
    "下階段並持續檢討精進各項作為，向議員及市民展現維護治安的決心。"
    "各項統計明細將以書面回復議員。")


def para(ordinal, speaker, content):
    return {"ordinal": ordinal, "speaker": speaker, "content": content}


def transcript_page(body):
    return ('<html><body><h6>第4屆第8次定期會會議紀錄</h6>'
            '<table id="table_AVRec">' + body + '</table></body></html>')


def turn(label, text):
    return ('<tr><td style="white-space: nowrap;" valign="top">' + label
            + '：</td><td data-voxel-avrecb="ParaDesc">' + text + '</td></tr>')


def question_part(record):
    return record["title"].split("議員問警察局：", 1)[1]


def check_records(case, records):
    ids = [record["external_id"] for record in records]
    case.assertEqual(len(ids), len(set(ids)))
    for record in records:
        case.assertLessEqual(len(question_part(record)), 120)
        if isinstance(record["outcome"], str):
            case.assertLessEqual(len(record["outcome"]), 120)
    return ids


def promise_records(records):
    return [record for record in records
            if record["external_id"].rsplit(":", 1)[-1] in ("承諾", "承諾2")]


class PromiseMatchTests(unittest.TestCase):
    def test_valid_wording(self):
        for text in ("會後再提供",
                     "我們會再了解後向議員回報",
                     "會再研議",
                     "將以書面回復",
                     "送市府研究辦理",
                     "未來會後提供"):
            with self.subTest(text=text):
                self.assertIsNotNone(promise_match(text))

    def test_done_refused_denied_and_non_str(self):
        for text in ("已於會後提供", "無法會後提供", "議會研議", "一再研議",
                     "持續加強巡邏", "", None):
            with self.subTest(text=text):
                self.assertIsNone(promise_match(text))


class TxgPromiseTests(unittest.TestCase):
    def test_long_reply_promise_past_120(self):
        paragraphs = [
            para(0, "何議員文海", "請問警察局詐騙案件數量與趨勢為何？"),
            para(1, "警察局局長", LONG_REPLY),
        ]
        exchanges = (pair_police_exchanges(paragraphs)
                     + topic_exchanges(paragraphs))
        records = exchange_records(MEETING, exchanges)
        check_records(self, records)
        self.assertEqual(len(records), 2)
        self.assertNotIn("會後提供", records[0]["outcome"])
        self.assertTrue(records[1]["external_id"].endswith(":承諾"))
        self.assertIn("詐騙", records[1]["title"])
        self.assertEqual(records[1]["outcome"], PROMISE)

    def test_promise_in_second_short_reply(self):
        paragraphs = [
            para(0, "何議員文海", "請問警察局詐騙案件數量與趨勢為何？"),
            para(1, "警察局局長",
                 "南屯區今年1月到7月640件，去年同期1,390件，下降約54%，"
                 "本局持續加強打詐宣導與攔阻。"),
            para(2, "何議員文海", "請問警察局各分局的詐騙件數能否提供？"),
            para(3, "警察局局長", "這個會後提供給議員。"),
        ]
        records = exchange_records(
            MEETING,
            pair_police_exchanges(paragraphs) + topic_exchanges(paragraphs))
        check_records(self, records)
        self.assertEqual(len(records), 2)
        self.assertTrue(records[1]["external_id"].endswith(":承諾"))
        self.assertIn("各分局", records[1]["title"])
        self.assertEqual(records[1]["outcome"], "這個會後提供給議員。")

    def test_short_answer_already_showing_promise(self):
        paragraphs = [
            para(0, "何議員文海", "請問警察局詐騙案件數量與趨勢為何？"),
            para(1, "警察局局長",
                 "報告議員，各分局的詳細數字我們會後提供給議員。"),
        ]
        self.assertEqual(topic_exchanges(paragraphs), [])
        records = exchange_records(
            MEETING,
            pair_police_exchanges(paragraphs) + topic_exchanges(paragraphs))
        self.assertEqual(len(records), 1)
        self.assertFalse(any(record["external_id"].endswith(":承諾")
                             for record in records))

    def test_three_promises_two_records(self):
        pad = "本年度各項勤務均依計畫推動並持續檢討成效。"
        paragraphs = [
            para(0, "何議員文海", "請問警察局治安工作的推動情形如何？"),
            para(1, "警察局局長", LONG_REPLY),
            para(2, "何議員文海", "再請問勤務配置的細節能否說明？"),
            para(3, "警察局局長",
                 "報告議員，" + pad + "勤務人力配置表會後補充給議員。"),
            para(4, "何議員文海", "再請問各項統計的執行率為何？"),
            para(5, "警察局局長",
                 "報告議員，統計項目均已按季彙整陳核。"
                 "統計明細將以書面回復議員。"),
        ]
        topics = [item["topic"] for item in topic_exchanges(paragraphs)]
        self.assertEqual(topics, ["承諾", "承諾2"])
        records = exchange_records(
            MEETING,
            pair_police_exchanges(paragraphs) + topic_exchanges(paragraphs))
        ids = check_records(self, records)
        self.assertEqual(len(records), 3)
        self.assertTrue(ids[1].endswith(":承諾"))
        self.assertTrue(ids[2].endswith(":承諾2"))
        again = exchange_records(
            MEETING,
            pair_police_exchanges(paragraphs) + topic_exchanges(paragraphs))
        self.assertEqual(
            ids, [record["external_id"] for record in again])


TAO_PROMISE_TEXT = (
    "(二十)警察局（115 年 9 月 3 日）\n"
    "陳議員雅倫問：請問警察局，今年詐騙案件的攔阻金額是多少？\n"
    "廖警察局長答：" + LONG_REPLY)

TAO_GI_TEXT = (
    "市政總質詢（115 年 10 月 19 日）\n"
    "陳議員雅倫問：請問警察局，今年詐騙案件的攔阻金額是多少？\n"
    "廖警察局長答：" + LONG_REPLY + "\n"
    "再問：請問交通局，行人號誌秒數能不能延長？\n"
    "陳交通局長答：行人號誌的秒數資料我們會後提供給議員。")


class TaoPromiseTests(unittest.TestCase):
    def test_report_interpellation_and_volume(self):
        retracted = []
        records = report_qa_records(TAO_PROMISE_TEXT, TAO_URL, retracted)
        ids = check_records(self, records)
        self.assertEqual(len(records), 2)
        self.assertTrue(ids[1].endswith(":承諾"))
        self.assertEqual(records[1]["outcome"], PROMISE)
        self.assertFalse(any(external_id.endswith((":承諾", ":承諾2"))
                             for external_id in retracted))

        retracted = []
        records = interpellation_qa_records(TAO_GI_TEXT, GI_URL, retracted)
        ids = check_records(self, records)
        self.assertEqual(len(records), 2)
        self.assertTrue(ids[1].endswith(":承諾"))
        self.assertEqual(records[1]["outcome"], PROMISE)
        for record in records:
            self.assertNotIn("交通", record["authority"])
            self.assertNotIn("號誌", record["outcome"] or "")
        self.assertFalse(any(external_id.endswith((":承諾", ":承諾2"))
                             for external_id in retracted))

        pages = [
            "（三）警察局（112年5月3日）\n"
            "陳議員雅倫問：請問警察局，今年詐騙案件的攔阻金額是多少？\n"
            "廖警察局長答：" + LONG_REPLY,
        ]
        records = volume_qa_records(pages, VOL_URL, 3, 1)
        ids = check_records(self, records)
        self.assertEqual(len(records), 2)
        self.assertTrue(ids[1].endswith(":承諾"))
        self.assertEqual(records[1]["outcome"], PROMISE)
        self.assertTrue(records[1]["official_url"].endswith("#page=1"))

    def test_ids_stable_across_parses(self):
        first = [r["external_id"] for r in
                 report_qa_records(TAO_PROMISE_TEXT, TAO_URL)]
        second = [r["external_id"] for r in
                  report_qa_records(TAO_PROMISE_TEXT, TAO_URL)]
        self.assertEqual(first, second)


class NtpPromiseTests(unittest.TestCase):
    def test_long_reply_promise(self):
        page = transcript_page(
            "<tr><td>出席</td><td>警察局局長方仰寧</td></tr>"
            + turn("林議員國春", "請問警察局今年詐騙案件的攔阻金額是多少？")
            + turn("方局長仰寧", LONG_REPLY))
        records = record_qa_records(NTP_MEETING, page)
        ids = check_records(self, records)
        self.assertEqual(len(records), 2)
        self.assertTrue(ids[1].endswith(":承諾"))
        self.assertEqual(records[1]["outcome"], PROMISE)
        again = record_qa_records(NTP_MEETING, page)
        self.assertEqual(
            ids, [record["external_id"] for record in again])


class TpePromiseTests(unittest.TestCase):
    def test_long_reply_promise(self):
        text = ("質詢日期：中華民國 115年 8月 14日 \n"
                "許議員淑華： \n  請問警察局今年詐騙案件的攔阻金額是多少？ \n"
                "警察局林局長炎田： \n  " + LONG_REPLY + " \n")
        records = oral_qa_records(
            TPE_MEETING,
            [{"url": TPE_URL, "key": "14108警部門13-1", "text": text}])
        ids = check_records(self, records)
        self.assertEqual(len(records), 2)
        self.assertTrue(ids[1].endswith(":承諾"))
        self.assertEqual(records[1]["outcome"], PROMISE)


TNN_PAGE1 = "\n".join([
    "時　間：中華民國114 年12 月01 日",
    "王議員小明：請問警察局，今年詐騙案件的攔阻金額是多少？",
    "警察局林局長大華：" + LONG_REPLY,
])
TNN_PAGE2 = "\n".join([
    "王議員小明：請問警察局，各項業務的推動情形如何？",
    "警察局林局長大華：" + LONG_REPLY2,
])


class TnnPromiseTests(unittest.TestCase):
    def test_promises_on_two_pages_same_sitting(self):
        pages = [TNN_PAGE1, TNN_PAGE2]
        retracted = []
        records = proceedings_qa_records(pages, TNN_URL, retracted=retracted)
        ids = check_records(self, records)
        self.assertEqual(len(records), 4)
        promises = promise_records(records)
        self.assertEqual(len(promises), 2)
        self.assertTrue(promises[0]["external_id"].endswith(":1:0:承諾"))
        self.assertTrue(promises[1]["external_id"].endswith(":2:0:承諾"))
        self.assertEqual(promises[0]["outcome"], PROMISE)
        self.assertEqual(promises[0]["official_url"], TNN_URL + "#page=1")
        self.assertEqual(promises[1]["official_url"], TNN_URL + "#page=2")
        self.assertFalse(any(external_id.endswith((":承諾", ":承諾2"))
                             for external_id in retracted))
        self.assertEqual(
            audit_record(promises[0], tnn_document(pages, 1)), [])
        again = proceedings_qa_records(pages, TNN_URL)
        self.assertEqual(
            ids, [record["external_id"] for record in again])


if __name__ == "__main__":
    unittest.main()
