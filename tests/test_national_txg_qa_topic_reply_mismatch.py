"""Taichung topic replies must match, including already stored records."""
import copy
from datetime import date
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.txg_qa import TxgQaAdapter, qa_source
from national.loader import load
from national.qa_shared import topic_reply_conflict
from national.store import ROOT, SqliteStore, sql_value
from national.txg_qa import topic_exchanges

from tests.test_national_sync_txg_qa import NationalSyncTxgQaTests


PID = "0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f"
OLD_PID = "12345678-1234-1234-1234-123456789abc"
DRUG_REPLY = "毒品案件持續溯源查緝，並加強各場所掃蕩。"
TRAFFIC_REPLY = "交通事故今年共一千二百件，較去年同期減少一成。"
SOURCE = next(s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))
    ["sources"] if s["national_source_id"] == "N-COUNCIL-TXG")


def paragraphs(question, answer, later=None):
    rows = [
        ("何議員文海", "請問警察局詐騙案件數量與趨勢為何？"),
        ("警察局局長", "南屯區今年1月到7月640件，去年同期1,390件，下降約54%，本局持續加強打詐宣導與攔阻。"),
        ("何議員文海", question),
        ("警察局局長", answer),
    ]
    if later:
        rows.append(("警察局交通警察大隊大隊長", later))
    return [{"ordinal": i, "speaker": speaker, "content": content}
            for i, (speaker, content) in enumerate(rows)]


def payload(rows):
    return {"success": True, "data": {
        "proceedingsId": PID, "meetingTypeName": "業務質詢",
        "sessionDisplay": "第4屆第9次定期會",
        "proceedingContents": [
            {"speaker": {"name": row["speaker"]}, "content": row["content"],
             "isDeleted": False} for row in rows]}}


class TopicReplyTests(unittest.TestCase):
    def test_reject_and_allow_later_reply(self):
        question = "請問交通事故今年的件數是多少？"
        rejected = []
        self.assertEqual(topic_exchanges(paragraphs(question, DRUG_REPLY), rejected), [])
        self.assertEqual(rejected, [(0, "交通事故")])
        rejected = []
        extras = topic_exchanges(paragraphs(question, DRUG_REPLY, TRAFFIC_REPLY), rejected)
        self.assertEqual(len(extras), 1)
        self.assertEqual((extras[0]["topic"], extras[0]["answer_excerpt"]),
                         ("交通事故", TRAFFIC_REPLY))

    def test_standalone_and_compatible_replies(self):
        self.assertEqual(topic_exchanges(paragraphs(
            "請問路口監視器今年增設數量為何？",
            "詐騙案件今年持續下降，本局加強攔阻與宣導作為。")), [])
        for question, answer, topic in [
            ("請問宿舍修繕與床位不足的問題？", "報告議員，已列入中程計畫逐年編列預算辦理改善。", "宿舍"),
            ("請問大雅派出所什麼時候可以改善？", "廳舍重建工程已列入中程計畫，明年開始動工。", "派出所"),
        ]:
            with self.subTest(topic=topic):
                self.assertEqual([x["topic"] for x in topic_exchanges(
                    paragraphs(question, answer))], [topic])

    def test_conflict_inputs(self):
        for topic, answer in [("未知", DRUG_REPLY), ("交通事故", None),
                              ("交通事故", "  ")]:
            self.assertFalse(topic_reply_conflict(topic, answer))
        self.assertTrue(topic_reply_conflict("交通事故", DRUG_REPLY))
        self.assertTrue(topic_reply_conflict("警力", "查緝毒品今年破獲三百件，持續溯源追查上游。"))

    def test_meeting_retracts_only_when_not_returned(self):
        adapter = TxgQaAdapter(qa_source(copy.deepcopy(SOURCE)), session=Mock(headers={}))
        topic_id = f"txg-qa:{PID}:0:交通事故"
        question = "請問交通事故今年的件數是多少？"
        for later in (None, TRAFFIC_REPLY):
            adapter.retracted_ids = []
            with patch.object(adapter, "request", return_value=payload(
                    paragraphs(question, DRUG_REPLY, later))):
                ids = [r["external_id"] for r in adapter._meeting_records(PID, "2026-05-20")]
            self.assertEqual(ids, [f"txg-qa:{PID}:0"] + ([topic_id] if later else []))
            self.assertEqual(topic_id in adapter.retracted_ids, later is None)

    def test_retracts_topic_even_without_main_record(self):
        adapter = TxgQaAdapter(qa_source(copy.deepcopy(SOURCE)), session=Mock(headers={}))
        rows = [{"ordinal": 0, "speaker": "何議員文海", "content": "請問交通事故今年的件數是多少？"},
                {"ordinal": 1, "speaker": "警察局局長", "content": DRUG_REPLY}]
        with patch.object(adapter, "request", return_value=payload(rows)):
            self.assertEqual(adapter._meeting_records(PID, "2026-05-20"), [])
        self.assertIn(f"txg-qa:{PID}:0:交通事故", adapter.retracted_ids)

    def test_stored_retraction_through_loader(self):
        store = SqliteStore(":memory:")
        self.addCleanup(store.close)
        store.apply_schema()
        source = qa_source(copy.deepcopy(SOURCE))
        source_id = source["national_source_id"]
        base = f"txg-qa:{OLD_PID}"
        rows = [(base + ":0:交通事故", DRUG_REPLY),
                (base + ":0:監視器", "監視器今年增設二百支並持續規劃中。"),
                (base + ":0", DRUG_REPLY), (base + ":5:竊盜", None)]
        statements = ["INSERT INTO sources (source_id,provider,official_authority,"
                      "jurisdiction,runner,rights_class,license,robots_status,"
                      "registry_sha256,updated_at) VALUES (" + sql_value(source_id)
                      + ",'p','a','j','r','c','l','s','h','t');"]
        for external_id, outcome in rows:
            statements.append("INSERT INTO records (source_id,kind,external_id,title,"
                              "official_url,fetched_at,content_sha256,rights_class,outcome) VALUES ("
                              + sql_value(source_id) + ",'council_qa'," + sql_value(external_id)
                              + ",'title','https://example.com','f','h','c'," + sql_value(outcome) + ");")
        store.execute_batch("\n".join(statements))
        adapter = TxgQaAdapter(source, session=Mock(headers={}), today=date(2026, 6, 1),
                               stored_outcomes=store.stored_outcomes(source_id))
        meeting = payload(paragraphs("請問宿舍修繕與床位不足的問題？",
                                     "報告議員，已列入中程計畫逐年編列預算辦理改善。"))
        with patch.object(adapter, "_meetings", return_value={PID: "2026-05-20"}), \
                patch.object(adapter, "request", return_value=meeting):
            result = load(store, source, adapter, runner=source["runner"])
        self.assertEqual((result["status"], result["deleted"]), ("OK", 1))
        self.assertIn("TXG QA stored check: 1 topic replies on a different topic", result["warnings"])
        remaining = store.external_ids(source_id)
        self.assertNotIn(rows[0][0], remaining)
        for external_id, _ in rows[1:]:
            self.assertIn(external_id, remaining)


class SyncOptionsTests(NationalSyncTxgQaTests):
    def test_stored_outcomes_only_for_live_run(self):
        for extra, expected in [(["--dry-run"], False), (["--apply-schema", "--ignore-fresh"], True)]:
            with self.subTest(extra=extra):
                code, constructor, _ = self.invoke(
                    ["national-sync", "--store", "sqlite::memory:", "--source", "N-COUNCIL-TXG-QA",
                     "--adapter", "txg_qa"] + extra)
                self.assertEqual(code, 0)
                self.assertEqual("stored_outcomes" in constructor.call_args.kwargs, expected)
                self.assertNotIn("stored_titles", constructor.call_args.kwargs)


if __name__ == "__main__":
    unittest.main()
