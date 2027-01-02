"""A police reply that directly follows another bureau's real answer must
not reuse the question that bureau already answered: the stored question
must be addressed to the police, else the exchange is dropped and the old
row is withdrawn on re-read."""
import hashlib
import unittest

from national.ntp_record import record_qa_records
from national.tao_qa import interpellation_qa_records, volume_qa_records
from national.tnn_qa import proceedings_qa_records
from national.tpe_oral import oral_qa_records

TAO_URL = ("https://www.tycc.gov.tw/upload/41/"
           "2026101915084497550第37次會議：市政總質詢.pdf")
TAO_PREFIX = ("tao-gi-qa:"
              + hashlib.sha256(TAO_URL.encode("utf-8")).hexdigest() + ":")
VOL_URL = ("https://www.tycc.gov.tw/upload/44/"
           "2024022314151093909壹、第3屆第1次定期會.pdf")
TNN_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r6.pdf"

HEADER = "第37次會議：市政總質詢（115 年 9 月 30 日）\n"
LAND_QUESTION = "李議員家興問：請問觀音這塊土地的地目變更與排水改善什麼時候完成？"
LAND_ANSWER = "陳地政局長答：地目變更案已送都市計畫委員會審議，排水工程預計明年六月完工。"
POLICE_ANSWER = "廖警察局長答：員警保險的部分今年已編列預算，全體外勤同仁都有投保意外險。"

DIALOGUE_1 = (
    HEADER
    + LAND_QUESTION + "\n"
    + LAND_ANSWER + "\n"
    + POLICE_ANSWER + "\n"
)
DIALOGUE_2 = (
    HEADER
    + "李議員家興問：請問外勤員警的保險有沒有全部納保？\n"
    + "再問：排水改善什麼時候完成？\n"
    + "陳水務局長答：排水改善工程已核定，預計明年六月完工，期程沒有延誤。\n"
    + POLICE_ANSWER + "\n"
)
LONG_QUESTION = (
    "李議員家興問：請問觀音這塊土地的地目變更案，市府送到上級審議已經三年多，"
    "為什麼到現在都還沒有下文？農民因為地目沒有變更，申請各項證明處處碰壁，"
    "公文來回好幾趟，地方民眾一等再等，排水改善工程又一拖再拖，"
    "每逢大雨就積水成災，居民苦不堪言，"
    "地目變更和排水改善到底什麼時候才能完成？外勤員警的保險有沒有全部納保？"
)
DIALOGUE_3 = (
    HEADER
    + LONG_QUESTION + "\n"
    + LAND_ANSWER + "\n"
    + POLICE_ANSWER + "\n"
)
DIALOGUE_4 = (
    HEADER
    + LAND_QUESTION + "\n"
    + "張市長答：這個部分請警察局長說明。\n"
    + POLICE_ANSWER + "\n"
)
DIALOGUE_PROMISE = (
    HEADER
    + "李議員家興問：請問觀音這塊土地的地目變更什麼時候完成？\n"
    + "陳地政局長答：地目變更案已送都市計畫委員會審議，預計明年六月核定。\n"
    + "廖警察局長答：相關統計資料會後提供給議員。\n"
)
# The same police chief speaks before AND after the land bureau's answer:
# dropping the bureau answer makes the two same-key police turns adjacent,
# so merge_qa_turns coalesces them into one block whose flag sits on the
# second member.
DIALOGUE_5 = (
    HEADER
    + LAND_QUESTION + "\n"
    + "廖警察局長答：地目的部分先請地政局長說明。\n"
    + LAND_ANSWER + "\n"
    + POLICE_ANSWER + "\n"
)
DIALOGUE_6 = (
    HEADER
    + LAND_QUESTION + "\n"
    + "廖警察局長答：地目的部分先請地政局長說明。\n"
    + "陳地政局長答：地目變更案已送都市計畫委員會審議，預計明年六月核定。\n"
    + "廖警察局長答：相關統計資料會後提供給議員。\n"
)
# A mayor's handoff between two different police speakers after the land
# bureau's answer: the dropped handoff group must not stop flagging, so
# the second police block still carries "after_other".
DIALOGUE_7 = (
    HEADER
    + LAND_QUESTION + "\n"
    + LAND_ANSWER + "\n"
    + "廖警察局長答：好。\n"
    + "張市長答：這個部分請警察局長說明。\n"
    + "游警察局副局長答：員警保險的部分今年已編列預算，"
    "全體外勤同仁都有投保意外險。\n"
)

NTP_G1 = "1fe86a82-deb8-4e2d-8cdd-b666262d4def"
NTP_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
           "?cBookAgendaID=" + NTP_G1)
NTP_MEETING = {"agenda_id": NTP_G1, "session_label": "第4屆第8次定期會",
               "title": "115-09-16三市政總質詢市政總質詢摘要紀錄會議紀錄影音紀錄",
               "event_date": "2026-09-16", "url": NTP_URL}
TPE_MEETING = {"session": "第14屆第5次定期會", "name": "市政總質詢",
               "date": "2026-09-16"}
TPE_URL = ("https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx"
           "?FileName=test.pdf")

ROAD_QUESTION = "請問中正路的道路改善計畫什麼時候會完工？"
ROAD_ANSWER = "中正路改善計畫已核定，預計明年三月完工通車。"
CLOSURE_ANSWER = "施工期間中正路部分路段道路封閉，員警會在現場指揮交通。"
PED_QUESTION = "請問行人穿越道的改善計畫什麼時候會完工？"


def ntp_page(body):
    return ('<html><body><h6>第4屆第8次定期會會議紀錄</h6>'
            '<table id="table_AVRec">' + body + '</table></body></html>')


def ntp_turn(label, text):
    return ('<tr><td style="white-space: nowrap;" valign="top">' + label
            + '：</td><td data-voxel-avrecb="ParaDesc">' + text + '</td></tr>')


def ntp_records(question):
    return record_qa_records(NTP_MEETING, ntp_page(
        "<tr><td>出席</td><td>警察局局長方仰寧、工務局局長詹榮鋒</td></tr>"
        + ntp_turn("林議員國春", question)
        + ntp_turn("詹局長榮鋒", ROAD_ANSWER)
        + ntp_turn("方局長仰寧", CLOSURE_ANSWER)))


def tnn_records(question):
    return proceedings_qa_records(
        ["\n".join([
            "李議員宗翰：" + question,
            "工務局詹局長榮鋒：" + ROAD_ANSWER,
            "警察局方局長仰寧：" + CLOSURE_ANSWER,
        ])],
        TNN_URL)


def tpe_records(question):
    return oral_qa_records(
        TPE_MEETING,
        [{"url": TPE_URL, "key": "k1",
          "text": "\n".join([
              "林議員國春：" + question,
              "詹局長榮鋒：" + ROAD_ANSWER,
              "警察局方局長仰寧：" + CLOSURE_ANSWER,
          ])}])


class TaoyuanAfterOtherBureauTests(unittest.TestCase):
    def test_answered_question_yields_no_record_and_retracts(self):
        retracted = []
        records = interpellation_qa_records(
            DIALOGUE_1, TAO_URL, retracted=retracted)
        self.assertEqual(records, [])
        self.assertIn(TAO_PREFIX + "0", retracted)

    def test_earlier_police_question_is_used_instead(self):
        records = interpellation_qa_records(DIALOGUE_2, TAO_URL)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["external_id"], TAO_PREFIX + "0")
        self.assertIn("員警", record["title"])
        self.assertNotIn("排水", record["title"])
        self.assertIn("員警", record["outcome"])

    def test_long_question_starts_at_the_police_sentence(self):
        records = interpellation_qa_records(DIALOGUE_3, TAO_URL)
        self.assertEqual(len(records), 1)
        question = records[0]["title"].split("議員問警察局：", 1)[1]
        self.assertTrue(question.startswith("外勤員警"))
        self.assertNotIn("地目", question)
        self.assertLessEqual(len(question), 120)

    def test_mayor_handoff_to_police_pairs_as_before(self):
        records = interpellation_qa_records(DIALOGUE_4, TAO_URL)
        self.assertEqual(len(records), 1)
        self.assertIn("地目", records[0]["title"])
        self.assertIn("員警", records[0]["outcome"])

    def test_volume_dialogue_yields_no_land_record(self):
        pages = [
            "．1．\n"
            "（一）警察局（112年5月3日）\n"
            + LAND_QUESTION + "\n"
            + LAND_ANSWER + "\n"
            + POLICE_ANSWER + "\n",
        ]
        records = volume_qa_records(pages, VOL_URL, 3, 1)
        self.assertEqual(records, [])
        self.assertFalse(any("地目" in record["title"] for record in records))

    def test_promise_after_other_bureau_answer_gives_no_record(self):
        retracted = []
        records = interpellation_qa_records(
            DIALOGUE_PROMISE, TAO_URL, retracted=retracted)
        self.assertEqual(records, [])
        self.assertFalse(any(
            record["external_id"].endswith((":承諾", ":承諾2"))
            for record in records))
        self.assertFalse(any(
            external_id.endswith((":承諾", ":承諾2"))
            for external_id in retracted))

    def test_flag_survives_same_speaker_turn_merge(self):
        retracted = []
        records = interpellation_qa_records(
            DIALOGUE_5, TAO_URL, retracted=retracted)
        self.assertEqual(records, [])
        self.assertIn(TAO_PREFIX + "0", retracted)

    def test_flag_survives_merge_for_promise_reply(self):
        retracted = []
        records = interpellation_qa_records(
            DIALOGUE_6, TAO_URL, retracted=retracted)
        self.assertEqual(records, [])
        self.assertIn(TAO_PREFIX + "0", retracted)

    def test_flag_carries_through_dropped_mayor_handoff(self):
        retracted = []
        records = interpellation_qa_records(
            DIALOGUE_7, TAO_URL, retracted=retracted)
        self.assertEqual(records, [])
        self.assertIn(TAO_PREFIX + "0", retracted)


class NewTaipeiAfterOtherBureauTests(unittest.TestCase):
    def test_answered_road_question_yields_no_record(self):
        self.assertEqual(ntp_records(ROAD_QUESTION), [])

    def test_pedestrian_question_is_kept(self):
        records = ntp_records(PED_QUESTION)
        self.assertEqual(len(records), 1)
        self.assertIn("行人", records[0]["title"])
        self.assertIn("道路封閉", records[0]["outcome"])


class TainanAfterOtherBureauTests(unittest.TestCase):
    def test_answered_road_question_yields_no_record(self):
        self.assertEqual(tnn_records(ROAD_QUESTION), [])

    def test_pedestrian_question_is_kept(self):
        records = tnn_records(PED_QUESTION)
        self.assertEqual(len(records), 1)
        self.assertIn("行人", records[0]["title"])
        self.assertIn("道路封閉", records[0]["outcome"])


class TaipeiAfterOtherBureauTests(unittest.TestCase):
    def test_answered_road_question_yields_no_record(self):
        self.assertEqual(tpe_records(ROAD_QUESTION), [])

    def test_pedestrian_question_is_kept(self):
        records = tpe_records(PED_QUESTION)
        self.assertEqual(len(records), 1)
        self.assertIn("行人", records[0]["title"])
        self.assertIn("道路封閉", records[0]["outcome"])


if __name__ == "__main__":
    unittest.main()
