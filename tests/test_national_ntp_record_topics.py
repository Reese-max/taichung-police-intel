import copy
import json
import unittest

from national.loader import normalize
from national.ntp_record import record_qa_records
from national.adapters.ntp_record import record_source
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
NWT = SOURCES["N-COUNCIL-NWT"]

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


def record_topics(records):
    """The QA_TOPIC_GROUPS label each record covers; the main record's topic
    is read from its title excerpt since its id carries no topic suffix."""
    topics = set()
    for record in records:
        tail = record["external_id"].rsplit(":", 1)[-1]
        if not tail.isdigit():
            topics.add(tail)
            continue
        for topic in ("監視器", "酒駕", "宿舍", "詐騙", "行人"):
            if topic in record["title"]:
                topics.add(topic)
    return topics


class NtpRecordTopicsTests(unittest.TestCase):
    def test_mayor_interlude_keeps_both_police_topics(self):
        page = transcript_page(
            ATTENDANCE
            + turn("林議員國春", "請問警察局路口監視器的布建進度到哪裡了？")
            + turn("方局長仰寧", "今年監視器已完成八成的建置目標，明年會全部完成。")
            + turn("林議員國春", "請問市長對本市未來四年市政建設的整體規劃為何？")
            + turn("侯市長友宜",
                   "市政建設以交通治安與教育三大主軸推動請各局處全力配合落實。")
            + turn("林議員國春", "那警察局在詐騙案件查緝上的成效如何？")
            + turn("方局長仰寧", "今年已查獲詐欺集團十五件，持續強化打詐宣導。"))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 2)
        main, extra = records
        self.assertTrue(main["external_id"].split(":")[-1].isdigit())
        main_topic = "監視器" if "監視器" in main["title"] else "詐騙"
        other = "詐騙" if main_topic == "監視器" else "監視器"
        self.assertTrue(extra["external_id"].endswith(":" + other))
        replies = {
            "監視器": "今年監視器已完成八成的建置目標，明年會全部完成。",
            "詐騙": "今年已查獲詐欺集團十五件，持續強化打詐宣導。",
        }
        for record in records:
            topic = "監視器" if "監視器" in record["title"] else "詐騙"
            self.assertEqual(record["outcome"], replies[topic])

    def test_three_topics_one_uninterrupted_exchange(self):
        page = transcript_page(
            ATTENDANCE
            + turn("林議員國春", "請問警察局酒駕取締的執法能量是否足夠？")
            + turn("方局長仰寧", "酒駕取締已增加臨檢場次三百場並持續強化。")
            + turn("林議員國春", "警察宿舍改建進度如何，同仁何時可以入住？")
            + turn("方局長仰寧", "宿舍改建已完成發包作業，預計明年底完工入住。")
            + turn("林議員國春", "詐騙案件層出不窮，警察局有什麼防制對策？")
            + turn("方局長仰寧", "已成立打詐專責小組加強查緝詐欺集團。"))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 3)
        self.assertEqual(record_topics(records), {"酒駕", "宿舍", "詐騙"})

    def test_chair_handoff_keeps_extra_record(self):
        page = transcript_page(
            ATTENDANCE
            + turn("林議員國春", "請問警察局監視器的覆蓋率現在多高？")
            + turn("方局長仰寧", "目前監視器覆蓋率已達九成，持續於治安要點增設。")
            + turn("林議員國春", "詐騙集團橫行，警察局的防制作為為何？")
            + turn("主　席", "請警察局方局長答復。")
            + turn("方局長仰寧", "已強化打詐查緝能量並加強宣導攔阻。"))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 2)
        self.assertTrue(
            records[1]["external_id"].endswith((":監視器", ":詐騙")))
        self.assertEqual(record_topics(records), {"監視器", "詐騙"})

    def test_fire_chief_reply_between_police_topics_gives_no_dorm_record(self):
        page = transcript_page(
            "<tr><td>出席</td><td>警察局局長方仰寧、消防局局長陳國忠</td></tr>"
            + turn("林議員國春", "請問警察局監視器維修率現在如何？")
            + turn("方局長仰寧", "監視器妥善率維持九成五以上，故障即時搶修。")
            + turn("林議員國春", "消防宿舍老舊，改建進度與經費為何？")
            + turn("陳局長國忠", "消防廳舍已編列預算分三年改建完成經費無虞。")
            + turn("林議員國春", "詐騙猖獗，警察局如何防制？")
            + turn("方局長仰寧", "已加強打詐宣導並提升查緝詐欺集團能量。"))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 2)
        self.assertEqual(record_topics(records), {"監視器", "詐騙"})
        for record in records:
            self.assertNotIn("宿舍", record["title"])
            self.assertNotIn("分三年改建", record["outcome"] or "")
            self.assertNotIn("陳國忠", record["authority"] or "")

    def test_same_topic_twice_and_two_councilors(self):
        page = transcript_page(
            ATTENDANCE
            + turn("林議員國春", "請問警察局監視器預算編列情形如何？")
            + turn("方局長仰寧", "監視器預算逐年編列持續增設並維護妥善率。")
            + turn("林議員國春", "詐騙手法翻新，警察局如何應對？")
            + turn("方局長仰寧", "已成立打詐中心加強宣導與攔阻作為。")
            + turn("林議員國春", "詐欺集團跨境作案，查緝上有何困難？")
            + turn("方局長仰寧", "跨境詐欺透過國際情資交換合作偵辦中。")
            + turn("陳議員淑華", "請問警察局詐騙報案量有無下降？")
            + turn("方局長仰寧", "詐騙報案量已連續三季下降仍持續防治中。"))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 3)
        fraud = [record for record in records if "詐" in record["title"]]
        self.assertEqual(len(fraud), 2)
        self.assertEqual({record["proposer"] for record in fraud},
                         {"林國春", "陳淑華"})

    def test_off_topic_reply_gives_no_extra_record(self):
        page = transcript_page(
            ATTENDANCE
            + turn("林議員國春", "請問警察局監視器的維修率如何？")
            + turn("方局長仰寧", "詐欺集團今年已查獲十五件並加強宣導打詐。"))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 1)

    def test_nine_topics_capped_at_six_extra(self):
        topics = ["詐騙", "毒品", "毒駕", "酒駕", "監視器",
                  "警力", "宿舍", "廳舍", "科技執法"]
        body = ATTENDANCE
        for topic in topics:
            body += turn("林議員國春", "請問警察局" + topic + "工作的推動如何？")
            body += turn("方局長仰寧",
                         "本局" + topic + "工作已依計畫持續加強辦理並檢討成效。")
        records = record_qa_records(MEETING, transcript_page(body))
        self.assertLessEqual(len(records), 7)
        self.assertGreaterEqual(len(records), 2)

    def test_single_question_record_unchanged(self):
        page = transcript_page(
            ATTENDANCE
            + turn("主　　　席", "宣布開議。")
            + turn("林議員國春", "請問警察局行人穿越道的取締標準為何，如何認定要開單？")
            + turn("方局長仰寧", "行人穿越道，是，各類的行人穿越道都依規定執法取締。"))
        records = record_qa_records(MEETING, page)
        self.assertEqual(records, [{
            "kind": "council_qa",
            "external_id": "ntp-rec:" + G1 + ":1",
            "title": "林國春議員問警察局："
                     "請問警察局行人穿越道的取締標準為何，如何認定要開單？",
            "case_number": "第4屆第8次定期會 市政總質詢",
            "event_date": "2026-09-16",
            "proposer": "林國春",
            "authority": "警察局方局長仰寧",
            "outcome": "行人穿越道，是，各類的行人穿越道都依規定執法取締。",
            "official_url": REC_URL,
        }])

    def test_ids_unique_normalize_and_excerpt_limits(self):
        page = transcript_page(
            ATTENDANCE
            + turn("林議員國春", "請問警察局酒駕取締的執法能量是否足夠？")
            + turn("方局長仰寧", "酒駕取締已增加臨檢場次三百場並持續強化。")
            + turn("林議員國春", "詐騙案件層出不窮，警察局有什麼防制對策？")
            + turn("方局長仰寧", "已成立打詐專責小組加強查緝詐欺集團。")
            + turn("黃議員大洲",
                   "請問警察局" + "關於行人安全與交通秩序" * 10 + "的執法作為？")
            + turn("方局長仰寧", "警察局已經" + "依規定加強取締與宣導" * 15 + "。"))
        records = record_qa_records(MEETING, page)
        ids = [record["external_id"] for record in records]
        self.assertEqual(len(ids), len(set(ids)))
        for record in records:
            normalize(record_source(copy.deepcopy(NWT)), record)
            self.assertLessEqual(
                len(record["title"].split("：", 1)[-1]), 120)
            self.assertLessEqual(len(record["outcome"]), 120)

    def test_word_split_by_line_break_still_recognised(self):
        page = transcript_page(
            ATTENDANCE
            + turn("林議員國春", "請問警察局路口監視\n器的布建進度到哪裡了？")
            + turn("方局長仰寧", "今年監視器已完成八成建置目標並持續增設維護中。")
            + turn("林議員國春", "詐騙集團猖獗，警察局防制成效如何？")
            + turn("方局長仰寧", "已強化打詐查緝能量並加強宣導攔阻。"))
        records = record_qa_records(MEETING, page)
        self.assertEqual(len(records), 2)
        self.assertIn("監視器", records[0]["title"])
        self.assertTrue(records[1]["external_id"].endswith(":詐騙"))


if __name__ == "__main__":
    unittest.main()
