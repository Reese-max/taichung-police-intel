"""Re-reading a council Q&A document withdraws stored rows whose position the
new parse no longer produces; a parse that lost over half the stored rows is
not trusted and withdraws nothing."""
import copy
import hashlib
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch

from national.adapters.tao_qa import TaoQaAdapter, qa_source as tao_qa_source
from national.adapters.tnn_qa import TnnQaAdapter, qa_source as tnn_qa_source
from national.adapters.txg_qa import TxgQaAdapter, qa_source as txg_qa_source
from national.loader import load
from national.qa_shared import stale_document_ids
from national.store import ROOT, SqliteStore, sql_value

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
TXG = SOURCES["N-COUNCIL-TXG"]
TAO = SOURCES["N-COUNCIL-TAO"]
TNN = SOURCES["N-COUNCIL-TNN"]

PID = "0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f"
OTHER_PID = "5b7a1234-8c9d-4e5f-a6b7-c8d9e0f1a2b3"

QUESTION = "請問警察局今年攔阻詐騙的件數是多少？"
ANSWER = "報告議員，今年迄今已攔阻詐騙1,234件，本局持續加強宣導。"
STORED_ANSWER = "報告議員，本局已有完整答復，並持續加強宣導。"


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


def url_hash(url):
    return hashlib.sha256(url.encode("utf-8")).hexdigest()


class StaleDocumentIdsTests(unittest.TestCase):
    def test_unfound_stored_id_is_returned(self):
        stored = [("txg-qa:m:0", "a"), ("txg-qa:m:1", "b")]
        self.assertEqual(
            stale_document_ids(stored, "txg-qa:m:", {"txg-qa:m:0"}),
            ["txg-qa:m:1"])

    def test_empty_found_ids_returns_empty(self):
        stored = [("txg-qa:m:0", "a"), ("txg-qa:m:1", "b")]
        self.assertEqual(stale_document_ids(stored, "txg-qa:m:", []), [])

    def test_halved_document_is_not_trusted(self):
        stored = [("txg-qa:m:0", "a"), ("txg-qa:m:1", "b"),
                  ("txg-qa:m:2", "c")]
        self.assertIsNone(
            stale_document_ids(stored, "txg-qa:m:", {"txg-qa:m:0"}))

    def test_other_prefixes_are_never_returned(self):
        stored = [("txg-qa:m:0", "a"), ("tao-qa:x:0", "b"), (None, "c")]
        self.assertEqual(
            stale_document_ids(stored, "txg-qa:m:", {"txg-qa:m:0"}), [])


class TaichungRereadTests(unittest.TestCase):
    def _adapter(self, stored_outcomes):
        source = txg_qa_source(copy.deepcopy(TXG))
        return TxgQaAdapter(source, session=Mock(headers={}),
                            today=date(2026, 8, 10), lookback_days=30,
                            stored_outcomes=stored_outcomes)

    def test_exchange_moved_to_ordinal_1_withdraws_old_row(self):
        adapter = self._adapter([
            ("txg-qa:" + PID + ":0", STORED_ANSWER),
            ("txg-qa:" + OTHER_PID + ":0", STORED_ANSWER),
        ])
        paragraphs = [
            ("主席", "休息十分鐘。"),
            ("吳議員佩芸", QUESTION),
            ("警察局吳局長敬田", ANSWER),
        ]
        with patch.object(adapter, "request",
                          return_value=meeting_payload(PID, paragraphs)):
            records = adapter._meeting_records(PID, "2026-08-31")
        self.assertEqual(
            [record["external_id"] for record in records],
            ["txg-qa:" + PID + ":1"])
        self.assertIn("txg-qa:" + PID + ":0", adapter.retracted_ids)
        self.assertNotIn("txg-qa:" + OTHER_PID + ":0", adapter.retracted_ids)

    def test_parse_with_no_records_withdraws_nothing(self):
        adapter = self._adapter([("txg-qa:" + PID + ":0", STORED_ANSWER)])
        paragraphs = [("主席", "休息十分鐘。")]
        with patch.object(adapter, "request",
                          return_value=meeting_payload(PID, paragraphs)):
            records = adapter._meeting_records(PID, "2026-08-31")
        self.assertEqual(records, [])
        self.assertNotIn("txg-qa:" + PID + ":0", adapter.retracted_ids)

    def test_halved_parse_withdraws_nothing_and_warns(self):
        adapter = self._adapter([
            ("txg-qa:" + PID + ":0", STORED_ANSWER),
            ("txg-qa:" + PID + ":1", STORED_ANSWER),
            ("txg-qa:" + PID + ":2", STORED_ANSWER),
        ])
        paragraphs = [
            ("吳議員佩芸", QUESTION),
            ("警察局吳局長敬田", ANSWER),
        ]
        with patch.object(adapter, "request",
                          return_value=meeting_payload(PID, paragraphs)):
            records = adapter._meeting_records(PID, "2026-08-31")
        self.assertEqual(
            [record["external_id"] for record in records],
            ["txg-qa:" + PID + ":0"])
        self.assertEqual(adapter.retracted_ids, [])
        self.assertIn(
            "TXG QA re-read kept stored rows: 1 found for " + PID,
            adapter.warnings)


class TaichungRereadLoadTests(unittest.TestCase):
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

    def test_reread_replaces_the_stale_row(self):
        self.seed(
            ("txg-qa:" + PID + ":0",
             "吳佩芸議員問警察局：請問警察局今年攔阻詐騙的件數是多少？",
             ANSWER))
        adapter = TxgQaAdapter(
            self.source, session=Mock(headers={}), today=date(2026, 8, 10),
            stored_outcomes=self.store.stored_outcomes(
                self.source["national_source_id"]),
            stored_titles=self.store.stored_titles(
                self.source["national_source_id"]))
        paragraphs = [
            ("主席", "休息十分鐘。"),
            ("吳議員佩芸", QUESTION),
            ("警察局吳局長敬田", ANSWER),
        ]

        def respond(url, *, max_bytes, **kwargs):
            if "FrontDetail" in url:
                return meeting_payload(PID, paragraphs)
            return list_payload(PID, "2026-08-09")

        with patch.object(adapter, "request", side_effect=respond):
            result = load(self.store, self.source, adapter,
                          runner=self.source["runner"])
        self.assertEqual(result["status"], "OK")
        self.assertEqual(result["deleted"], 1)
        remaining = self.store.external_ids(self.source["national_source_id"])
        self.assertNotIn("txg-qa:" + PID + ":0", remaining)
        self.assertIn("txg-qa:" + PID + ":1", remaining)
        self.assertEqual(
            len([external_id for external_id in remaining
                 if external_id.startswith("txg-qa:" + PID + ":")]), 1)


TAO_PAGE = ('<html><body>'
            '<a href="/upload/41/'
            '2026102012000000000第38次會議：警察局工作報告及說明.pdf">'
            '警察局工作報告</a>'
            '<a href="/upload/41/'
            '2026101915084497550第37次會議：市政總質詢.pdf">市政總質詢</a>'
            "</body></html>")
TAO_REPORT_URL = ("https://www.tycc.gov.tw/upload/41/"
                  "2026102012000000000第38次會議：警察局工作報告及說明.pdf")
TAO_GI_URL = ("https://www.tycc.gov.tw/upload/41/"
              "2026101915084497550第37次會議：市政總質詢.pdf")
TAO_TEXT = ("(二十)警察局（115 年 9 月 3 日）\n"
            "陳議員雅倫問：請說明詐騙案件統計。\n"
            "廖警察局長答：今年詐騙案件較去年同期下降約兩成。\n")
TAO_EMPTY_TEXT = "(二十)警察局（115 年 9 月 3 日）\n本日無質詢紀錄。\n"


class TaoyuanRereadTests(unittest.TestCase):
    def _fetch(self, stored_outcomes, texts):
        source = tao_qa_source(copy.deepcopy(TAO))
        adapter = TaoQaAdapter(source, session=Mock(headers={}),
                               stored_outcomes=stored_outcomes)
        responses = [Mock(content=TAO_PAGE.encode("utf-8"))]
        responses += [Mock(content=b"%PDF-1") for _ in texts]
        with patch.object(adapter, "response", side_effect=responses), \
                patch("national.adapters.tao_qa.pdf_text",
                      side_effect=texts):
            records, _ = adapter.fetch(source, None)
        return adapter, records

    def test_stale_rows_of_both_pdf_kinds_are_withdrawn(self):
        adapter, records = self._fetch([
            ("tao-qa:" + url_hash(TAO_REPORT_URL) + ":9", STORED_ANSWER),
            ("tao-gi-qa:" + url_hash(TAO_GI_URL) + ":9", STORED_ANSWER),
        ], [TAO_TEXT, TAO_TEXT])
        self.assertEqual(len(records), 2)
        self.assertEqual(
            sorted(adapter.retracted_ids),
            sorted(["tao-qa:" + url_hash(TAO_REPORT_URL) + ":9",
                    "tao-gi-qa:" + url_hash(TAO_GI_URL) + ":9"]))

    def test_parse_with_no_records_withdraws_nothing(self):
        adapter, _ = self._fetch([
            ("tao-qa:" + url_hash(TAO_REPORT_URL) + ":0", STORED_ANSWER),
            ("tao-gi-qa:" + url_hash(TAO_GI_URL) + ":0", STORED_ANSWER),
        ], [TAO_EMPTY_TEXT, TAO_EMPTY_TEXT])
        self.assertNotIn(
            "tao-qa:" + url_hash(TAO_REPORT_URL) + ":0",
            adapter.retracted_ids)
        self.assertNotIn(
            "tao-gi-qa:" + url_hash(TAO_GI_URL) + ":0",
            adapter.retracted_ids)


TNN_PAGE = """<html><body><table><tbody>
<tr><td>2026/6/30</td><td>臺南市議會第4屆第6次定期會議事錄</td>
<td><a href="warehouse/ORCA/r6.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
</tbody></table></body></html>"""
TNN_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r6.pdf"
TNN_OTHER_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r5.pdf"
TNN_TEXT = ("時　間：中華民國115年5月12日(二)\n"
            "李議員小明：請說明詐騙案件統計。\n"
            "警察局林局長大華：今年詐騙案件較去年同期下降約兩成。\n")
TNN_EMPTY_TEXT = "時間：中華民國115年5月12日(二)\n封面頁：沒有發言。\n"


class TainanRereadTests(unittest.TestCase):
    def _fetch(self, stored_outcomes, pages):
        source = tnn_qa_source(copy.deepcopy(TNN))
        adapter = TnnQaAdapter(source, session=Mock(headers={}),
                               stored_outcomes=stored_outcomes)

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
            return Mock(content=TNN_PAGE.encode("utf-8"))

        with patch.object(adapter, "response", side_effect=respond), \
                patch("national.adapters.tnn_qa.pdf_pages",
                      return_value=pages):
            records, _ = adapter.fetch(source, None)
        return adapter, records

    def test_stale_page_index_is_withdrawn(self):
        adapter, records = self._fetch([
            ("tnn-qa:" + url_hash(TNN_URL) + ":1:5", STORED_ANSWER),
            ("tnn-qa:" + url_hash(TNN_OTHER_URL) + ":1:0", STORED_ANSWER),
        ], [TNN_TEXT])
        self.assertEqual(len(records), 1)
        self.assertIn(
            "tnn-qa:" + url_hash(TNN_URL) + ":1:5", adapter.retracted_ids)
        self.assertNotIn(
            "tnn-qa:" + url_hash(TNN_OTHER_URL) + ":1:0",
            adapter.retracted_ids)

    def test_parse_with_no_records_withdraws_nothing(self):
        adapter, records = self._fetch([
            ("tnn-qa:" + url_hash(TNN_URL) + ":1:0", STORED_ANSWER),
        ], [TNN_EMPTY_TEXT])
        self.assertEqual(records, [])
        self.assertNotIn(
            "tnn-qa:" + url_hash(TNN_URL) + ":1:0", adapter.retracted_ids)


if __name__ == "__main__":
    unittest.main()
