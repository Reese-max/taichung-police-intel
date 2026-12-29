"""One questioning yields one extra council_qa record per additional police topic."""
import copy
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch

from national.adapters.txg_qa import TxgQaAdapter
from national.loader import normalize
from national.qa_shared import excerpt_around
from national.store import ROOT
from national.txg_qa import exchange_records, pair_police_exchanges, topic_exchanges

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

MEETING = {
    "proceedings_id": "0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f",
    "date": "2026-08-31",
    "session_display": "第4屆第9次定期會",
    "meeting_type": "業務質詢",
}

FRAUD_ANSWER = "南屯區今年1月到7月640件，去年同期1,390件，下降約54%，本局持續加強打詐宣導與攔阻。"


def para(ordinal, speaker, content):
    return {"ordinal": ordinal, "speaker": speaker, "content": content}


def multi_topic_paragraphs():
    return [
        para(0, "何議員文海", "請問警察局詐騙案件數量與趨勢為何？"),
        para(1, "警察局局長", FRAUD_ANSWER),
        para(2, "何議員文海", "請問路口監視器今年增設數量與預算為何？"),
        para(3, "警察局局長", "報告議員，今年度路口監視器增設二百支，明年續編預算逐步汰換老舊鏡頭。"),
        para(4, "何議員文海", "請問警察宿舍改建與床位不足的問題如何解決？"),
        para(5, "警察局局長", "報告議員，宿舍改建已列入中程計畫，今年先整修兩處並補足床位需求。"),
    ]


class TopicExchangeTests(unittest.TestCase):
    def test_additional_topics_each_yield_one_extra_exchange(self):
        paragraphs = multi_topic_paragraphs()
        self.assertEqual(len(pair_police_exchanges(paragraphs)), 1)
        extras = topic_exchanges(paragraphs)
        self.assertEqual([item["topic"] for item in extras], ["監視器", "宿舍"])
        camera, dorm = extras
        self.assertEqual(camera["councilor"], "何文海")
        self.assertEqual(camera["question_ordinal"], 0)
        self.assertEqual(camera["answer_ordinal"], 3)
        self.assertEqual(camera["answerer"], "警察局局長")
        self.assertIn("監視器", camera["question_excerpt"])
        self.assertIn("監視器", camera["answer_excerpt"])
        self.assertEqual(dorm["question_ordinal"], 0)
        self.assertEqual(dorm["answer_ordinal"], 5)
        self.assertIn("宿舍", dorm["question_excerpt"])
        self.assertIn("宿舍", dorm["answer_excerpt"])
        for item in extras:
            self.assertLessEqual(len(item["question_excerpt"]), 120)
            self.assertLessEqual(len(item["answer_excerpt"]), 120)

    def test_exchange_records_give_distinct_topic_ids(self):
        exchanges = pair_police_exchanges(multi_topic_paragraphs()) + topic_exchanges(
            multi_topic_paragraphs())
        records = exchange_records(MEETING, exchanges)
        self.assertEqual(len(records), 3)
        ids = [record["external_id"] for record in records]
        self.assertEqual(len(set(ids)), 3)
        base = "txg-qa:0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f:0"
        self.assertEqual(ids[0], base)
        self.assertEqual(ids[1], base + ":監視器")
        self.assertEqual(ids[2], base + ":宿舍")

    def test_topic_must_be_non_blank_str(self):
        exchange = pair_police_exchanges(multi_topic_paragraphs())[0]
        for topic in ("", "  ", None, 5, True):
            with self.subTest(topic=topic), self.assertRaises(ValueError):
                exchange_records(MEETING, [dict(exchange, topic=topic)])

    def test_topic_in_main_excerpts_is_covered(self):
        paragraphs = [
            para(0, "何議員文海", "請問警察局詐騙案件與路口監視器增設進度為何？"),
            para(1, "警察局局長", FRAUD_ANSWER),
            para(2, "何議員文海", "請問監視器預算何時核定？"),
            para(3, "警察局局長", "報告議員，監視器預算已送審，核定後即辦理招標增設作業。"),
        ]
        self.assertEqual(len(pair_police_exchanges(paragraphs)), 1)
        self.assertEqual(topic_exchanges(paragraphs), [])

    def test_same_topic_twice_yields_one_extra(self):
        paragraphs = [
            para(0, "何議員文海", "請問警察局詐騙案件數量為何？"),
            para(1, "警察局局長", FRAUD_ANSWER),
            para(2, "何議員文海", "請問路口監視器數量是否足夠？"),
            para(3, "警察局局長", "報告議員，監視器現有三千支並持續增設中。"),
            para(4, "何議員文海", "請問老舊監視器汰換期程為何？"),
            para(5, "警察局局長", "報告議員，老舊監視器分批汰換，今年先換五百支。"),
        ]
        extras = topic_exchanges(paragraphs)
        self.assertEqual(len(extras), 1)
        self.assertEqual(extras[0]["topic"], "監視器")
        self.assertEqual(extras[0]["answer_ordinal"], 3)

    def test_two_topics_in_question_but_answer_names_one(self):
        paragraphs = [
            para(0, "何議員文海", "請問警察局詐騙案件數量為何？"),
            para(1, "警察局局長", FRAUD_ANSWER),
            para(2, "何議員文海", "請問監視器增設與宿舍改建的規劃為何？"),
            para(3, "警察局局長", "報告議員，監視器今年增設二百支並持續規劃中。"),
        ]
        extras = topic_exchanges(paragraphs)
        self.assertEqual([item["topic"] for item in extras], ["監視器"])

    def test_single_topic_kept_when_answer_lacks_term(self):
        paragraphs = [
            para(0, "何議員文海", "請問警察局詐騙案件數量為何？"),
            para(1, "警察局局長", FRAUD_ANSWER),
            para(2, "何議員文海", "請問宿舍修繕與床位不足的問題？"),
            para(3, "警察局局長", "報告議員，已列入中程計畫逐年編列預算辦理改善。"),
        ]
        extras = topic_exchanges(paragraphs)
        self.assertEqual([item["topic"] for item in extras], ["宿舍"])
        self.assertIn("宿舍", extras[0]["question_excerpt"])

    def test_non_substantive_answer_gives_nothing(self):
        paragraphs = [
            para(0, "何議員文海", "請問警察局詐騙案件數量為何？"),
            para(1, "警察局局長", FRAUD_ANSWER),
            para(2, "何議員文海", "請問宿舍修繕與床位不足的問題？"),
            para(3, "警察局局長", "好。"),
        ]
        self.assertEqual(topic_exchanges(paragraphs), [])

    def test_at_most_four_extras_per_run(self):
        paragraphs = [
            para(0, "何議員文海", "請問警察局詐騙案件數量為何？"),
            para(1, "警察局局長", FRAUD_ANSWER),
            para(2, "何議員文海", "請問路口監視器增設情形為何？"),
            para(3, "警察局局長", "報告議員，監視器今年增設二百支並持續規劃。"),
            para(4, "何議員文海", "請問警察宿舍改建進度為何？"),
            para(5, "警察局局長", "報告議員，宿舍改建已列計畫並逐年辦理。"),
            para(6, "何議員文海", "請問酒駕取締件數與情形為何？"),
            para(7, "警察局局長", "報告議員，酒駕取締件數較去年增加並持續執法。"),
            para(8, "何議員文海", "請問檢舉案件如何受理審核？"),
            para(9, "警察局局長", "報告議員，檢舉案件均依法受理並依程序審核。"),
            para(10, "何議員文海", "請問毒品查緝成效與作為為何？"),
            para(11, "警察局局長", "報告議員，毒品案件溯源查緝並加強掃蕩。"),
        ]
        extras = topic_exchanges(paragraphs)
        self.assertEqual(
            [item["topic"] for item in extras],
            ["監視器", "宿舍", "酒駕", "檢舉"])

    def test_chair_or_other_councilor_ends_the_run(self):
        paragraphs = [
            para(0, "何議員文海", "請問警察局詐騙案件數量為何？"),
            para(1, "警察局局長", FRAUD_ANSWER),
            para(2, "主席", "休息十分鐘。"),
            para(3, "何議員文海", "請問路口監視器增設進度為何？"),
            para(4, "警察局局長", "報告議員，監視器今年增設二百支並持續規劃。"),
            para(5, "王議員建民", "請問警察宿舍改建進度為何？"),
            para(6, "警察局局長", "報告議員，宿舍改建已列計畫並逐年辦理。"),
        ]
        self.assertEqual(len(pair_police_exchanges(paragraphs)), 3)
        self.assertEqual(topic_exchanges(paragraphs), [])

    def test_excerpt_around_reaches_term_deep_in_text(self):
        text = ("本席關心治安。" + "議員持續追問路口安全改善的具體作為，" * 20
                + "監視器覆蓋率仍然不足。")
        self.assertGreater(text.find("監視器"), 300)
        result = excerpt_around(text, ("監視器",))
        self.assertIn("監視器", result)
        self.assertLessEqual(len(result), 120)
        self.assertTrue(result.startswith("…"))

    def test_excerpt_around_starts_at_sentence_start_when_term_fits(self):
        text = "本席關心治安。請問路口監視器增設進度與期程為何？"
        result = excerpt_around(text, ("監視器",))
        self.assertEqual(result, "請問路口監視器增設進度與期程為何？")

    def test_excerpt_around_without_term_is_excerpt(self):
        self.assertEqual(excerpt_around("  前段文字\n其次  ", ("監視器",)), "前段文字 其次")

    def test_all_records_pass_loader_normalize(self):
        source = SOURCES["N-COUNCIL-TXG"]
        exchanges = pair_police_exchanges(multi_topic_paragraphs()) + topic_exchanges(
            multi_topic_paragraphs())
        for record in exchange_records(MEETING, exchanges):
            normalize(source, record)


class TopicAdapterTests(unittest.TestCase):
    def test_meeting_records_include_topic_records(self):
        source = copy.deepcopy(SOURCES["N-COUNCIL-TXG"])
        adapter = TxgQaAdapter(source, session=Mock(headers={}),
                               today=date(2026, 8, 10), lookback_days=30)
        payload = {"success": True, "data": {
            "proceedingsId": MEETING["proceedings_id"],
            "meetingTypeName": "業務質詢",
            "sessionDisplay": "第4屆第9次定期會",
            "proceedingContents": [
                {"speaker": {"name": row["speaker"]}, "content": row["content"],
                 "isDeleted": False}
                for row in multi_topic_paragraphs()
            ],
        }}
        with patch.object(adapter, "request", return_value=payload) as request:
            records = adapter._meeting_records(MEETING["proceedings_id"], "2026-08-31")
        request.assert_called_once()
        ids = [record["external_id"] for record in records]
        base = "txg-qa:" + MEETING["proceedings_id"] + ":0"
        self.assertEqual(ids, [base, base + ":監視器", base + ":宿舍"])
        for record in records:
            normalize(source, record)


if __name__ == "__main__":
    unittest.main()
