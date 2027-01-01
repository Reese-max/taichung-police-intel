import unittest

from national.ntp_record import record_qa_records

G1 = "1fe86a82-deb8-4e2d-8cdd-b666262d4def"
REC_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
           "?cBookAgendaID=" + G1)


def transcript_page(body):
    return ('<html><body><h6>第4屆第8次定期會會議紀錄</h6>'
            '<table id="table_AVRec">' + body + '</table></body></html>')


def turn(label, text):
    return ('<tr><td style="white-space: nowrap;" valign="top">' + label
            + '：</td><td data-voxel-avrecb="ParaDesc">' + text + '</td></tr>')


ATTENDANCE = "<tr><td>出席</td><td>警察局局長方仰寧</td></tr>"

MEETING = {"agenda_id": G1, "session_label": "第4屆第8次定期會",
           "title": "115-09-16三市政總質詢市政總質詢摘要紀錄會議紀錄影音紀錄",
           "event_date": "2026-09-16", "url": REC_URL}

Q_DORM = "豐原分局的宿舍已經很老舊，警察局有沒有編列改建的預算？"
A_ACK = "有的。"
Q_SHORT = "局長，什麼時候可以完工？"
A_DORM = "工程預定明年六月完成，之後會協助同仁分批搬遷入住。"


class NtpRecordShortQuestionTests(unittest.TestCase):
    def test_short_followup_joins_earlier_question(self):
        page = transcript_page(
            ATTENDANCE
            + turn("林議員國春", Q_DORM)
            + turn("方局長仰寧", A_ACK)
            + turn("林議員國春", Q_SHORT)
            + turn("方局長仰寧", A_DORM))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertTrue(record["title"].endswith(Q_DORM + "…" + Q_SHORT))
        self.assertEqual(record["outcome"], A_DORM)
        self.assertRegex(record["external_id"],
                         r"^ntp-rec:" + G1 + r":\d+$")

    def test_extra_topic_record_still_stored(self):
        first_reply = "宿舍改建經費已編列並完成初步規劃設計。"
        page = transcript_page(
            ATTENDANCE
            + turn("林議員國春", Q_DORM)
            + turn("方局長仰寧", first_reply)
            + turn("林議員國春", Q_SHORT)
            + turn("方局長仰寧", A_DORM))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 2)
        main, extra = records
        self.assertTrue(main["title"].endswith(Q_DORM + "…" + Q_SHORT))
        self.assertEqual(main["outcome"], A_DORM)
        self.assertTrue(extra["external_id"].endswith(":宿舍"))
        self.assertEqual(extra["outcome"], first_reply)

    def test_other_councilors_earlier_turn_not_used(self):
        page = transcript_page(
            ATTENDANCE
            + turn("黃議員淑君", Q_DORM)
            + turn("林議員國春", Q_SHORT)
            + turn("方局長仰寧", A_DORM))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["proposer"], "林國春")
        self.assertTrue(
            record["title"].endswith("議員問警察局：" + Q_SHORT))

    def test_off_topic_reply_leaves_short_question(self):
        page = transcript_page(
            ATTENDANCE
            + turn("林議員國春",
                   "請問局長，科技執法今年新增幾處，選址的原則又是什麼？")
            + turn("方局長仰寧", "好的。")
            + turn("林議員國春", "局長，什麼時候可以提供？")
            + turn("方局長仰寧",
                   "詐欺案件今年受理三千二百件，本局會持續加強攔阻與宣導。"))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 1)
        self.assertTrue(records[0]["title"].endswith(
            "議員問警察局：局長，什麼時候可以提供？"))

    def test_long_earlier_turn_excerpt_keeps_topic(self):
        long_turn = ("本席要問的是，豐原分局宿舍已經非常老舊，"
                     + "相關改建經費與規劃進度本席已多次質詢，" * 15
                     + "警察局到底有沒有具體的改建期程？")
        self.assertGreaterEqual(len(long_turn), 300)
        page = transcript_page(
            ATTENDANCE
            + turn("林議員國春", long_turn)
            + turn("方局長仰寧", A_ACK)
            + turn("林議員國春", Q_SHORT)
            + turn("方局長仰寧", A_DORM))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 1)
        question = records[0]["title"].split("議員問警察局：", 1)[1]
        self.assertLessEqual(len(question), 120)
        self.assertIn("宿舍", question)
        self.assertTrue(question.endswith(Q_SHORT))


if __name__ == "__main__":
    unittest.main()
