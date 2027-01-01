"""Taoyuan 2022-2023 session volumes: police unit-head replies
(警察局<單位><官銜>答： and <區>分局長答：) kept as police answers."""
import unittest

from national.answer_audit import agency_verdict
from national.tao_qa import (
    _is_police_label,
    interpellation_qa_records,
    report_qa_records,
    volume_qa_records,
)

VOLUME_URL = ("https://www.tycc.gov.tw/upload/44/"
              "2024022314151093909%E5%A3%B9%E3%80%81%E7%AC%AC3%E5%B1%86"
              "%E7%AC%AC1%E6%AC%A1%E5%AE%9A%E6%9C%9F%E6%9C%83.pdf")
INTERPELLATION_URL = "https://www.tycc.gov.tw/upload/41/x.pdf"
REPORT_URL = ("https://www.tycc.gov.tw/upload/41/"
              "2026100110000000000警察局工作報告及說明.pdf")

PAGE = (
    "（一）警察局（112年5月3日）\n"
    "王議員小明問：請問警察局，詐欺集團車手的查緝成效如何？\n"
    "警察局刑事警察大隊大隊長答：今年已查獲詐欺集團車手三百人並持續向上溯源追查。\n"
    "李議員小華問：請問中壢分局如何加強校園周邊巡邏勤務？\n"
    "中壢分局長答：本分局已增加校園周邊巡邏班次並配合護童勤務執行。\n"
    "陳議員大雄問：請問消防局火災搶救訓練如何辦理？\n"
    "消防局第一救災救護大隊大隊長答：本大隊每月辦理火災搶救訓練並定期測驗考核成績。\n"
    "張議員淑芬問：請問欠稅案件如何處理？\n"
    "地方稅務局中壢分局長答：欠稅案件均依規定移送執行並持續輔導民眾分期繳納。\n"
)

GI_TEXT = ("第37次會議：市政總質詢（115 年 9 月 30 日）\n" + PAGE)

REPORT_TEXT = (
    "警察局工作報告及說明（115 年 9 月 30 日）\n"
    "王議員小明問：請問警察局交通事故防制作為如何？\n"
    "警察局交通警察大隊大隊長答：本大隊已加強路口執法與事故防制宣導。\n"
    "再問：請問後續精進作為為何？\n"
    "廖警察局長答：本局將持續精進交通執法並滾動檢討成效。\n"
)

POLICE_LABELS = {
    "許警察局長": True,
    "警察局刑事警察大隊大隊長": True,
    "警察局交通警察大隊副大隊長": True,
    "警察局督察長": True,
    "中壢分局長": True,
    "張分局長": True,
    "內壢派出所所長": True,
    "地方稅務局中壢分局長": False,
    "消防局第一救災救護大隊大隊長": False,
    "陳交通局長": False,
    "張市長": False,
    "林科長": False,
    "消防局長": False,
}


class VolumeUnitHeadTests(unittest.TestCase):
    def test_unit_head_and_precinct_replies_stored(self):
        records = volume_qa_records([PAGE], VOLUME_URL, 3, 1)
        self.assertEqual(len(records), 2)
        self.assertEqual(records[0]["proposer"], "王小明")
        self.assertEqual(records[0]["authority"], "警察局刑事警察大隊大隊長")
        self.assertEqual(
            records[0]["outcome"],
            "今年已查獲詐欺集團車手三百人並持續向上溯源追查。")
        self.assertTrue(records[0]["external_id"].endswith(":0"))
        self.assertEqual(records[1]["proposer"], "李小華")
        self.assertEqual(records[1]["authority"], "中壢分局長")
        self.assertEqual(
            records[1]["outcome"],
            "本分局已增加校園周邊巡邏班次並配合護童勤務執行。")
        self.assertTrue(records[1]["external_id"].endswith(":2"))
        for record in records:
            self.assertEqual(record["event_date"], "2023-05-03")

    def test_half_width_colons_same_records(self):
        page = PAGE.replace("問：", "問:").replace("答：", "答:")
        records = volume_qa_records([page], VOLUME_URL, 3, 1)
        self.assertEqual(
            [(r["proposer"], r["authority"]) for r in records],
            [("王小明", "警察局刑事警察大隊大隊長"), ("李小華", "中壢分局長")])

    def test_interpellation_same_replies(self):
        records = interpellation_qa_records(GI_TEXT, INTERPELLATION_URL)
        self.assertEqual(
            [(r["proposer"], r["authority"]) for r in records],
            [("王小明", "警察局刑事警察大隊大隊長"), ("李小華", "中壢分局長")])

    def test_report_reply_not_glued_into_question(self):
        records = report_qa_records(REPORT_TEXT, REPORT_URL)
        self.assertTrue(records)
        for record in records:
            self.assertNotIn("大隊長答", record["title"])
            self.assertNotIn("加強路口執法", record["title"])
            self.assertNotIn("事故防制宣導", record["title"])

    def test_is_police_label_table(self):
        for label, expected in POLICE_LABELS.items():
            self.assertIs(_is_police_label(label), expected, label)

    def test_agency_verdict_agrees(self):
        self.assertEqual(agency_verdict("中壢分局長"), "police")
        self.assertNotEqual(agency_verdict("地方稅務局中壢分局長"), "police")


if __name__ == "__main__":
    unittest.main()
