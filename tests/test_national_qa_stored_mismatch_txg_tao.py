"""Taichung and Taoyuan council_qa rows whose question and police reply are on
different topics are filtered out of new records and withdrawn from the store,
the same way Tainan already withdraws them."""
import contextlib
import copy
import importlib.util
import io
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch

from national.adapters.tao_qa import TaoQaAdapter, qa_source as tao_qa_source
from national.adapters.txg_qa import TxgQaAdapter, qa_source as txg_qa_source
from national.loader import load
from national.store import ROOT, SqliteStore, sql_value

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
TXG = SOURCES["N-COUNCIL-TXG"]
TAO = SOURCES["N-COUNCIL-TAO"]

MEETING_ID = "0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f"
OTHER_MEETING_ID = "5b7a1234-8c9d-4e5f-a6b7-c8d9e0f1a2b3"

FRAUD_Q = "請問警察局詐騙案件數量與趨勢為何？"
FRAUD_A = ("南屯區今年1月到7月640件，去年同期1,390件，下降約54%，"
           "本局持續加強打詐宣導與攔阻。")
MANPOWER_Q = "請問警察局，本市警力缺額要怎麼補足？"
DRUG_A = "查緝毒品今年破獲三百件，持續溯源追查上游。"
MANPOWER_A = "今年已分發新進員警五十名，警力缺額會逐年補足。"

STORED_TITLE = "王小明議員問警察局：本市警力比例偏低，請問警察局要怎麼補足？"

HEADER = "第37次會議：市政總質詢（115 年 9 月 30 日）\n"
TRAFFIC_Q = "請問局長，科技執法今年新增幾處？"
TRAFFIC_A = "科技執法今年新增十二處，以事故熱點優先設置。"
GOOD_GI_TEXT = (HEADER + "陳議員雅倫問：" + TRAFFIC_Q
                + "\n廖警察局長答：" + TRAFFIC_A)

TAO_PDF_URL = ("https://www.tycc.gov.tw/upload/41/"
               "2026101915084497550第37次會議：市政總質詢.pdf")
TAO_PAGE = ('<html><body><a href="/upload/41/'
            '2026101915084497550第37次會議：市政總質詢.pdf">市政總質詢</a>'
            "</body></html>")


def meeting_payload(pid, paragraphs):
    return {"success": True, "data": {
        "proceedingsId": pid,
        "meetingTypeName": "業務質詢",
        "sessionDisplay": "第4屆第9次定期會",
        "proceedingContents": [
            {"speaker": {"name": speaker}, "content": content,
             "isDeleted": False}
            for speaker, content in paragraphs
        ],
    }}


def list_payload(pid, day):
    return {"success": True, "data": {
        "totalPages": 1,
        "data": [{"proceedingsId": pid, "date": day + "T00:00:00",
                  "meetingTypeName": "業務質詢"}],
    }}


class TaichungMismatchFilterTests(unittest.TestCase):
    def run_meeting(self, last_answer):
        source = txg_qa_source(copy.deepcopy(TXG))
        adapter = TxgQaAdapter(source, session=Mock(headers={}),
                               today=date(2026, 8, 10), lookback_days=30)
        paragraphs = [
            ("何議員文海", FRAUD_Q),
            ("警察局局長", FRAUD_A),
            ("何議員文海", MANPOWER_Q),
            ("警察局局長", last_answer),
        ]
        with patch.object(adapter, "request",
                          return_value=meeting_payload(MEETING_ID, paragraphs)):
            return adapter._meeting_records(MEETING_ID, "2026-08-31"), adapter

    def test_mismatched_per_topic_record_is_filtered_and_retracted(self):
        records, adapter = self.run_meeting(DRUG_A)
        self.assertEqual(
            [record["external_id"] for record in records],
            ["txg-qa:" + MEETING_ID + ":0"])
        self.assertEqual(adapter.retracted_ids,
                         ["txg-qa:" + MEETING_ID + ":0:警力"])

    def test_on_topic_per_topic_record_is_kept(self):
        records, adapter = self.run_meeting(MANPOWER_A)
        self.assertEqual(
            [record["external_id"] for record in records],
            ["txg-qa:" + MEETING_ID + ":0",
             "txg-qa:" + MEETING_ID + ":0:警力"])
        self.assertEqual(adapter.retracted_ids, [])


class TaichungStoredCheckTests(unittest.TestCase):
    def setUp(self):
        self.store = SqliteStore(":memory:")
        self.addCleanup(self.store.close)
        self.store.apply_schema()
        self.source = txg_qa_source(copy.deepcopy(TXG))

    def seed(self, *rows):
        statements = [
            "INSERT INTO sources (source_id,provider,official_authority,"
            "jurisdiction,runner,rights_class,license,robots_status,"
            "registry_sha256,updated_at) VALUES ("
            + sql_value(self.source["national_source_id"])
            + ",'p','a','j','r','c','l','s','h','t');"]
        for external_id, title, outcome in rows:
            statements.append(
                "INSERT INTO records (source_id,kind,external_id,title,"
                "official_url,fetched_at,content_sha256,rights_class,outcome)"
                " VALUES (" + sql_value(self.source["national_source_id"])
                + ",'council_qa'," + sql_value(external_id)
                + "," + sql_value(title)
                + ",'https://yishi.tccc.gov.tw/meeting-records/x','f','h','c',"
                + sql_value(outcome) + ");")
        self.store.execute_batch("\n".join(statements))

    def test_mismatched_stored_record_is_deleted(self):
        self.seed(
            ("txg-qa:" + MEETING_ID + ":5:警力", STORED_TITLE, DRUG_A),
            ("txg-qa:" + MEETING_ID + ":6:警力", STORED_TITLE, MANPOWER_A),
            ("txg-qa:" + MEETING_ID + ":7:警力", STORED_TITLE, None))
        adapter = TxgQaAdapter(
            self.source, session=Mock(headers={}), today=date(2026, 8, 10),
            stored_outcomes=self.store.stored_outcomes(
                self.source["national_source_id"]),
            stored_titles=self.store.stored_titles(
                self.source["national_source_id"]))
        unrelated = [("陳議員雅倫", TRAFFIC_Q), ("警察局局長", TRAFFIC_A)]

        def respond(url, *, max_bytes, **kwargs):
            if "FrontDetail" in url:
                return meeting_payload(OTHER_MEETING_ID, unrelated)
            return list_payload(OTHER_MEETING_ID, "2026-08-09")

        with patch.object(adapter, "request", side_effect=respond):
            result = load(self.store, self.source, adapter,
                          runner=self.source["runner"])
        self.assertEqual(result["status"], "OK")
        self.assertEqual(result["deleted"], 1)
        self.assertIn(
            "TXG QA stored check: 1 question and reply on different topics",
            result["warnings"])
        remaining = self.store.external_ids(self.source["national_source_id"])
        self.assertNotIn("txg-qa:" + MEETING_ID + ":5:警力", remaining)
        self.assertIn("txg-qa:" + MEETING_ID + ":6:警力", remaining)
        self.assertIn("txg-qa:" + MEETING_ID + ":7:警力", remaining)


class TaoyuanStoredCheckTests(unittest.TestCase):
    def test_mismatched_stored_rows_of_both_kinds_are_retracted(self):
        source = tao_qa_source(copy.deepcopy(TAO))
        adapter = TaoQaAdapter(
            source, session=Mock(headers={}),
            stored_outcomes=[
                ("tao-gi-qa:aaaa:0", DRUG_A),
                ("tao-qa:bbbb:0", DRUG_A),
                ("tao-qa:cccc:0", MANPOWER_A)],
            stored_titles={
                "tao-gi-qa:aaaa:0": STORED_TITLE,
                "tao-qa:bbbb:0": STORED_TITLE,
                "tao-qa:cccc:0": STORED_TITLE})
        with patch.object(adapter, "response",
                          side_effect=[Mock(content=TAO_PAGE.encode("utf-8")),
                                       Mock(content=b"%PDF-1")]), \
                patch("national.adapters.tao_qa.pdf_text",
                      return_value=GOOD_GI_TEXT):
            adapter.fetch(source, None)
        self.assertIn("tao-gi-qa:aaaa:0", adapter.retracted_ids)
        self.assertIn("tao-qa:bbbb:0", adapter.retracted_ids)
        self.assertNotIn("tao-qa:cccc:0", adapter.retracted_ids)
        self.assertIn(
            "TAO QA stored check: 2 question and reply on different topics",
            adapter.warnings)


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_qa_mismatch_txg_tao", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncStoredCheckTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def seed(self, source_id, *rows):
        statements = [
            "INSERT OR IGNORE INTO sources (source_id,provider,"
            "official_authority,jurisdiction,runner,rights_class,license,"
            "robots_status,registry_sha256,updated_at) VALUES ("
            + sql_value(source_id)
            + ",'p','a','j','r','c','l','s','h','t');"]
        for external_id, title, outcome in rows:
            statements.append(
                "INSERT OR IGNORE INTO records (source_id,kind,external_id,"
                "title,official_url,fetched_at,content_sha256,rights_class,"
                "outcome)"
                " VALUES (" + sql_value(source_id) + ",'council_qa',"
                + sql_value(external_id) + "," + sql_value(title)
                + ",'https://example.test/x','f','h','c',"
                + sql_value(outcome) + ");")
        self.store.execute_batch("\n".join(statements))

    def invoke(self, adapter_name, qa_source_row, argv, rows=()):
        # main() closes the store it opened, so each invocation gets a fresh one.
        self.store = SqliteStore(":memory:")
        self.addCleanup(self.store.close)
        self.store.apply_schema()
        self.seed(qa_source_row["national_source_id"], *rows)
        constructor = Mock(return_value=Mock())
        source_id = qa_source_row["national_source_id"]
        with patch.object(self.cli, "ADAPTERS", {adapter_name: constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {source_id: adapter_name}), \
                patch.object(self.cli, "SqliteStore",
                             lambda path: self.store), \
                patch.object(self.cli, "load", return_value={
                    "source_id": source_id, "status": "OK",
                    "exit_code": 0, "warnings": []}), \
                patch.dict(self.cli.os.environ,
                           {"NATIONAL_RUNNER": qa_source_row["runner"]}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor

    def run_source(self, adapter_name, qa_source_row, extra, rows):
        source_id = qa_source_row["national_source_id"]
        return self.invoke(
            adapter_name, qa_source_row,
            ["national-sync", "--store", "sqlite::memory:", "--source",
             source_id, *extra], rows)

    def test_daily_run_passes_stored_rows_to_txg_and_tao(self):
        cases = (
            ("txg_qa", txg_qa_source(copy.deepcopy(TXG)),
             "txg-qa:x:5:警力"),
            ("tao_qa", tao_qa_source(copy.deepcopy(TAO)),
             "tao-qa:x:5"),
        )
        for adapter_name, source, external_id in cases:
            with self.subTest(adapter=adapter_name):
                code, constructor = self.run_source(
                    adapter_name, source, [],
                    [(external_id, STORED_TITLE, DRUG_A)])
                self.assertEqual(code, 0)
                constructor.assert_called_once()
                kwargs = constructor.call_args.kwargs
                self.assertEqual(
                    kwargs["stored_outcomes"], [(external_id, DRUG_A)])
                self.assertEqual(
                    kwargs["stored_titles"], {external_id: STORED_TITLE})

    def test_dry_run_and_backfill_pass_no_stored_rows(self):
        cases = (
            ("txg_qa", txg_qa_source(copy.deepcopy(TXG)),
             "txg-qa:x:5:警力"),
            ("tao_qa", tao_qa_source(copy.deepcopy(TAO)),
             "tao-qa:x:5"),
        )
        for adapter_name, source, external_id in cases:
            for extra in (["--dry-run"], ["--backfill"]):
                with self.subTest(adapter=adapter_name, extra=extra):
                    code, constructor = self.run_source(
                        adapter_name, source, extra,
                        [(external_id, STORED_TITLE, DRUG_A)])
                    self.assertEqual(code, 0)
                    constructor.assert_called_once()
                    kwargs = constructor.call_args.kwargs
                    self.assertNotIn("stored_outcomes", kwargs)
                    self.assertNotIn("stored_titles", kwargs)


if __name__ == "__main__":
    unittest.main()
