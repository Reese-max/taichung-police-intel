"""Questions about manpower, congestion or saliva screening must not be stored
with a reply on a different topic, and stored Tainan mismatches are retracted."""
import copy
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.tnn_qa import TnnQaAdapter, qa_source
from national.loader import load
from national.store import ROOT, SqliteStore, sql_value
from national.tnn_qa import is_mismatched_pair, proceedings_qa_records
from national.txg_qa import pair_police_exchanges

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
TNN = SOURCES["N-COUNCIL-TNN"]

URL = "https://www.tncc.gov.tw/warehouse/ORCA/r6.pdf"

MANPOWER_QUESTION = "本市警力比例偏低，請問警察局要怎麼補足？"
DRUG_REPLY = "查緝毒品今年破獲三百件，持續溯源追查上游。"
CONGESTION_QUESTION = "請問警察局，上下班時段交通壅塞怎麼改善？"
FRAUD_REPLY = "本局持續到社區辦理防詐宣導，今年已辦理二百場次。"
SALIVA_QUESTION = "請問警察局，唾液毒品快篩試劑今年採購多少？"
SITING_REPLY = "派出所選址要考量周邊動線，新址預定明年完成規劃。"

MISMATCHED = [
    (MANPOWER_QUESTION, DRUG_REPLY),
    (CONGESTION_QUESTION, FRAUD_REPLY),
    (SALIVA_QUESTION, SITING_REPLY),
]
MATCHED = [
    (MANPOWER_QUESTION, "已增補警力支援毒品查緝專案，今年分發新進員警五十名。"),
    (CONGESTION_QUESTION, "本局會加強取締違規停車，並在尖峰時段派員疏導。"),
    (MANPOWER_QUESTION, "本局會逐年檢討並向中央積極爭取，請議員支持。"),
]

LIST_PAGE = """<html><body><table><tbody>
<tr><td>2026/6/30</td><td>臺南市議會第4屆第6次定期會議事錄</td>
<td><a href="warehouse/ORCA/r6.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
</tbody></table></body></html>"""


def page(question, answer):
    return "王議員小明：" + question + "\n警察局林局長大華：" + answer


def stored_title(question):
    return "王小明議員問警察局：" + question


class MismatchedReplyDroppedTests(unittest.TestCase):
    def test_each_mismatched_pair_yields_no_record_and_retracts_index(self):
        for question, answer in MISMATCHED:
            with self.subTest(question=question):
                retracted = []
                records = proceedings_qa_records(
                    [page(question, answer)], URL, retracted=retracted)
                self.assertEqual(records, [])
                self.assertEqual(len(retracted), 1)
                self.assertTrue(retracted[0].startswith("tnn-qa:"))
                self.assertTrue(retracted[0].endswith(":1:0"))

    def test_each_on_topic_pair_keeps_one_unchanged_record(self):
        for question, answer in MATCHED:
            with self.subTest(question=question):
                retracted = []
                records = proceedings_qa_records(
                    [page(question, answer)], URL, retracted=retracted)
                self.assertEqual(len(records), 1)
                self.assertEqual(records[0]["title"], stored_title(question))
                self.assertEqual(records[0]["outcome"], answer)
                self.assertEqual(retracted, [])

    def test_taichung_pairing_drops_the_mismatch(self):
        dropped = []
        result = pair_police_exchanges(
            [{"ordinal": 0, "speaker": "王議員小明",
              "content": MANPOWER_QUESTION},
             {"ordinal": 1, "speaker": "警察局局長",
              "content": DRUG_REPLY}],
            dropped=dropped)
        self.assertEqual(result, [])
        self.assertEqual(dropped, [0])


class IsMismatchedPairTests(unittest.TestCase):
    def test_true_for_stored_title_with_different_topic_outcome(self):
        self.assertTrue(
            is_mismatched_pair(stored_title(MANPOWER_QUESTION), DRUG_REPLY))

    def test_false_for_blank_outcome(self):
        title = stored_title(MANPOWER_QUESTION)
        self.assertFalse(is_mismatched_pair(title, None))
        self.assertFalse(is_mismatched_pair(title, ""))
        self.assertFalse(is_mismatched_pair(title, "   "))

    def test_false_for_non_stored_title(self):
        self.assertFalse(is_mismatched_pair(None, DRUG_REPLY))
        self.assertFalse(is_mismatched_pair("王小明議員質詢摘要", DRUG_REPLY))


class RetractMismatchEndToEndTests(unittest.TestCase):
    def setUp(self):
        self.store = SqliteStore(":memory:")
        self.addCleanup(self.store.close)
        self.store.apply_schema()
        self.source = qa_source(copy.deepcopy(TNN))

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
                + ",'https://www.tncc.gov.tw/pdf/x','f','h','c',"
                + sql_value(outcome) + ");")
        self.store.execute_batch("\n".join(statements))

    def test_stored_titles_returns_id_to_title_dict(self):
        self.seed(
            ("tnn-qa:aaaa:1:0", stored_title(MANPOWER_QUESTION), DRUG_REPLY),
            ("tnn-qa:bbbb:2:0", stored_title(CONGESTION_QUESTION), None))
        self.assertEqual(
            self.store.stored_titles(self.source["national_source_id"]),
            {"tnn-qa:aaaa:1:0": stored_title(MANPOWER_QUESTION),
             "tnn-qa:bbbb:2:0": stored_title(CONGESTION_QUESTION)})

    def test_mismatched_stored_record_is_deleted(self):
        self.seed(
            ("tnn-qa:aaaa:1:0", stored_title(MANPOWER_QUESTION), DRUG_REPLY),
            ("tnn-qa:bbbb:2:0", stored_title(MANPOWER_QUESTION), MATCHED[0][1]),
            ("tnn-qa:cccc:3:0", stored_title(CONGESTION_QUESTION), None))
        adapter = TnnQaAdapter(
            self.source, session=Mock(headers={}),
            stored_outcomes=self.store.stored_outcomes(
                self.source["national_source_id"]),
            stored_titles=self.store.stored_titles(
                self.source["national_source_id"]))

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
            return Mock(content=LIST_PAGE.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        real_page = page(MANPOWER_QUESTION, MATCHED[0][1])
        with patch("national.adapters.tnn_qa.pdf_pages",
                   return_value=[real_page]):
            result = load(self.store, self.source, adapter,
                          runner=self.source["runner"])
        self.assertEqual(result["status"], "OK")
        self.assertEqual(result["deleted"], 1)
        self.assertIn(
            "TNN QA stored check: 1 question and reply on different topics",
            result["warnings"])
        remaining = self.store.external_ids(self.source["national_source_id"])
        self.assertNotIn("tnn-qa:aaaa:1:0", remaining)
        self.assertIn("tnn-qa:bbbb:2:0", remaining)
        self.assertIn("tnn-qa:cccc:3:0", remaining)


if __name__ == "__main__":
    unittest.main()
