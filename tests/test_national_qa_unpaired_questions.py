import copy
import hashlib
import unittest
from unittest.mock import Mock, patch

from national.adapters.tnn_qa import TnnQaAdapter, qa_source
from national.loader import load
from national.qa_shared import names_police
from national.store import SqliteStore, sql_value
from national.tao_qa import report_qa_records, interpellation_qa_records
from national.tnn_qa import proceedings_qa_records
from tests.test_national_tnn_qa_topic_mismatch import TNN, LIST_PAGE

TNN_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r6.pdf"
TAO_URL = "https://www.tycc.gov.tw/upload/41/x.pdf"
PAIRS = [
    ("請問警察局，上下班時段交通壅塞怎麼改善？", "本局持續到社區辦理防詐宣導，今年已辦理二百場次。"),
    ("請問警察局，唾液毒品快篩試劑今年採購多少？", "派出所選址要考量周邊動線，新址預定明年完成規劃。"),
    ("本市警力比例偏低，請問警察局要怎麼補足？", "查緝毒品今年破獲三百件，持續溯源追查上游。"),
]
FRAUD_QUESTION = "請問警察局，詐騙案件今年下降多少？"
FRAUD_ANSWER = "詐騙案件今年較去年同期下降約兩成，持續加強攔阻。"


def tnn(question, answer=None):
    return "王議員小明：" + question + ("\n警察局林局長大華：" + answer if answer else "")


def tao(question, answer=None):
    return ("第37次會議：市政總質詢（115 年 9 月 30 日）\n陳議員雅倫問：" + question
            + ("\n廖警察局長答：" + answer if answer else ""))


class UnpairedQuestionsTests(unittest.TestCase):
    def test_tainan_mismatches(self):
        for question, answer in PAIRS:
            with self.subTest(question=question):
                retracted = []
                records = proceedings_qa_records([tnn(question, answer)], TNN_URL, retracted=retracted)
                self.assertEqual(len(records), 1)
                self.assertEqual(records[0]["title"], "王小明議員問警察局：" + question)
                self.assertIsNone(records[0]["outcome"])
                self.assertEqual(records[0]["authority"], "警察局")
                self.assertTrue(records[0]["external_id"].endswith(":1:0"))
                self.assertEqual(retracted, [])

    def test_tainan_cross_page(self):
        records = proceedings_qa_records([tnn(PAIRS[0][0]), "警察局林局長大華：" + PAIRS[0][1]], TNN_URL)
        self.assertEqual(len(records), 1)
        self.assertIsNone(records[0]["outcome"])
        self.assertTrue(records[0]["external_id"].endswith(":1:0"))
        self.assertTrue(records[0]["official_url"].endswith("#page=1"))

    def test_taoyuan_mismatch(self):
        for parse in (report_qa_records, interpellation_qa_records):
            with self.subTest(parse=parse.__name__):
                retracted = []
                records = parse(tao(*PAIRS[0]), TAO_URL, retracted=retracted)
                self.assertEqual(len(records), 1)
                self.assertIsNone(records[0]["outcome"])
                self.assertEqual(records[0]["event_date"], "2026-09-30")
                self.assertEqual(records[0]["authority"], "警察局")
                self.assertTrue(records[0]["external_id"].endswith(":0"))
                self.assertEqual(retracted, [])

    def test_joint_report_and_police_names(self):
        joint_url = "https://www.tycc.gov.tw/upload/41/警察局及交通局工作報告.pdf"
        retracted = []
        records = report_qa_records(tao(*PAIRS[0]), joint_url, retracted=retracted)
        self.assertEqual(len(records), 1)
        self.assertIsNone(records[0]["outcome"])
        self.assertEqual(retracted, [])
        self.assertTrue(names_police("請問 警\n察局"))
        self.assertFalse(names_police(None))
        self.assertFalse(names_police("請問局長"))

    def test_paired_reply_wins(self):
        tnn_text = tnn(*PAIRS[0]) + "\n" + tnn(FRAUD_QUESTION, FRAUD_ANSWER)
        tao_text = tao(*PAIRS[0]) + "\n陳議員雅倫問：" + FRAUD_QUESTION + "\n廖警察局長答：" + FRAUD_ANSWER
        for records in (proceedings_qa_records([tnn_text], TNN_URL),
                        report_qa_records(tao_text, TAO_URL),
                        interpellation_qa_records(tao_text, TAO_URL)):
            self.assertEqual(len(records), 1)
            self.assertEqual(records[0]["outcome"], FRAUD_ANSWER)

    def test_no_police_word_or_no_reply(self):
        question = "請問局長，科技執法今年新增幾處？"
        for parse, text, url in ((lambda t, u, r: proceedings_qa_records([t], u, retracted=r), tnn, TNN_URL),
                                 (lambda t, u, r: report_qa_records(t, u, retracted=r), tao, TAO_URL),
                                 (lambda t, u, r: interpellation_qa_records(t, u, retracted=r), tao, TAO_URL)):
            retracted = []
            self.assertEqual(parse(text(question, PAIRS[0][1]), url, retracted), [])
            self.assertTrue(any(value.endswith(":0") for value in retracted))
            self.assertEqual(parse(text(PAIRS[0][0]), url, []), [])

    def test_loader_round_trip(self):
        store = SqliteStore(":memory:")
        self.addCleanup(store.close)
        store.apply_schema()
        source = qa_source(copy.deepcopy(TNN))
        source_id = source["national_source_id"]
        external_id = "tnn-qa:" + hashlib.sha256(TNN_URL.encode()).hexdigest() + ":1:0"
        store.execute_batch(
            "INSERT INTO sources (source_id,provider,official_authority,jurisdiction,runner,rights_class,license,robots_status,registry_sha256,updated_at) VALUES ("
            + sql_value(source_id) + ",'p','a','j','r','c','l','s','h','t');"
            + "INSERT INTO records (source_id,kind,external_id,title,official_url,fetched_at,content_sha256,rights_class,outcome) VALUES ("
            + sql_value(source_id) + ",'council_qa'," + sql_value(external_id) + ","
            + sql_value("王小明議員問警察局：" + PAIRS[2][0]) + ",'https://www.tncc.gov.tw/pdf/x','f','h','c',"
            + sql_value(PAIRS[2][1]) + ");")

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
            return Mock(content=LIST_PAGE.encode("utf-8"))

        for attempt in range(2):
            adapter = TnnQaAdapter(source, session=Mock(headers={}),
                                   stored_outcomes=store.stored_outcomes(source_id),
                                   stored_titles=store.stored_titles(source_id))
            with patch.object(adapter, "response", side_effect=respond), patch(
                    "national.adapters.tnn_qa.pdf_pages", return_value=[tnn(*PAIRS[2])]):
                result = load(store, source, adapter, runner=source["runner"])
            self.assertEqual(result["status"], "OK")
            self.assertIn(external_id, store.external_ids(source_id))
            self.assertIsNone(dict(store.stored_outcomes(source_id))[external_id])
            if attempt:
                self.assertEqual(result["changed"], 0)


if __name__ == "__main__":
    unittest.main()
