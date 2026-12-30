import re
import unittest
import uuid
from pathlib import Path

import national.qa_shared as qa_shared
import national.tao_qa as tao_qa
import national.tnn_qa as tnn_qa
import national.txg_qa as txg_qa


def para(ordinal, speaker, content):
    return {"ordinal": ordinal, "speaker": speaker, "content": content}


TXG_PARAGRAPHS = [
    para(0, "吳議員佩芸", "請問警察局，今年酒駕取締件數是多少？"),
    para(1, "警察局吳局長敬田", "今年酒駕取締共一千二百件，較去年同期增加一成。"),
    para(2, "張廖議員乃綸", "請問警察局，西屯區今年詐騙案件增加多少件？"),
    para(3, "警察局吳局長敬田", "西屯區今年詐騙案件共六百四十件，較去年同期減少一成。"),
]

TNN_TEXT = "\n".join([
    "李議員宗翰：請問警察局，安平區路口監視器什麼時候修好？",
    "張廖議員大明：請問警察局，今年詐騙案件增加多少件？",
    "警察局方局長仰寧：今年詐騙案件共一千二百件，較去年同期減少一成，本局會持續加強宣導。",
])

TAO_URL = "https://www.tycc.gov.tw/upload/41/test.pdf"
TAO_TEXT = "\n".join([
    "(二十)警察局（115 年 9 月 3 日）",
    "陳議員雅倫問：請問警察局，今年酒駕取締件數是多少？",
    "廖警察局長答：今年酒駕取締共一千二百件，較去年同期增加一成。",
    "張廖議員大明問：請問警察局，今年詐騙案件增加多少件？",
    "廖警察局長答：今年詐騙案件共八百件，較去年同期減少一成，會持續加強宣導。",
])


class CouncilorNameTests(unittest.TestCase):
    def test_compound_surnames_recognised(self):
        self.assertEqual(txg_qa.councilor_name("張廖議員乃綸"), "張廖乃綸")
        self.assertEqual(txg_qa.councilor_name("歐陽議員大明"), "歐陽大明")
        self.assertEqual(txg_qa.councilor_name("吳議員佩芸"), "吳佩芸")

    def test_non_councilor_labels_stay_unrecognised(self):
        self.assertIsNone(txg_qa.councilor_name("副張議員大明"))
        self.assertIsNone(txg_qa.councilor_name("議員"))
        self.assertIsNone(txg_qa.councilor_name("主席(張議長清照)"))


class TxgCompoundSurnameTests(unittest.TestCase):
    def test_pair_police_exchanges(self):
        exchanges = txg_qa.pair_police_exchanges(TXG_PARAGRAPHS)
        self.assertEqual(
            [exchange["councilor"] for exchange in exchanges],
            ["吳佩芸", "張廖乃綸"],
        )
        self.assertEqual(exchanges[1]["question_ordinal"], 2)
        self.assertEqual(exchanges[1]["answer_ordinal"], 3)

    def test_exchange_records(self):
        exchanges = txg_qa.pair_police_exchanges(TXG_PARAGRAPHS)
        meeting = {"proceedings_id": str(uuid.uuid4()), "date": "2026-08-31"}
        records = txg_qa.exchange_records(meeting, exchanges)
        self.assertEqual(len(records), 2)
        self.assertEqual(records[1]["proposer"], "張廖乃綸")
        self.assertTrue(
            records[1]["title"].startswith("張廖乃綸議員問警察局："))


class TnnCompoundSurnameTests(unittest.TestCase):
    def test_reply_goes_to_compound_surname_councilor(self):
        exchanges = tnn_qa.parse_exchanges(TNN_TEXT)
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(exchanges[0]["councilor"], "張廖大明")
        self.assertEqual(exchanges[0]["turn_index"], 1)
        self.assertIn("詐騙", exchanges[0]["question_excerpt"])
        self.assertNotIn(
            "李宗翰", [exchange["councilor"] for exchange in exchanges])


class TaoCompoundSurnameTests(unittest.TestCase):
    def _check_records(self, records):
        self.assertEqual(len(records), 2)
        self.assertEqual(
            [record["proposer"] for record in records], ["陳雅倫", "張廖大明"])
        self.assertNotIn("張廖", records[0]["outcome"])
        self.assertNotIn("詐騙", records[0]["outcome"])
        self.assertIn("詐騙", records[1]["outcome"])
        self.assertEqual(records[1]["event_date"], "2026-09-03")

    def test_report_qa_records(self):
        self._check_records(tao_qa.report_qa_records(TAO_TEXT, TAO_URL))

    def test_interpellation_qa_records(self):
        self._check_records(
            tao_qa.interpellation_qa_records(TAO_TEXT, TAO_URL))


class CompoundSurnameListParityTests(unittest.TestCase):
    def test_matches_query_gateway_list(self):
        gateway = (
            Path(__file__).resolve().parent.parent
            / "workers" / "query-gateway" / "src" / "national-ask.js"
        )
        source = gateway.read_text(encoding="utf-8")
        match = re.search(
            r"export const COMPOUND_SURNAMES = Object\.freeze\(\[([^\]]*)\]\)",
            source,
        )
        self.assertIsNotNone(match)
        names = re.findall(r'"([^"]+)"', match.group(1))
        self.assertEqual(list(qa_shared.COMPOUND_SURNAMES), names)


if __name__ == "__main__":
    unittest.main()
