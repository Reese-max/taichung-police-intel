"""A police reply must not be paired with a question another bureau already
answered: with other_breaks=False a substantive reply by another titled
official followed by a councilor turn bounds where the question may come
from."""
import hashlib
import unittest

from national.qa_shared import merge_qa_turns
from national.tnn_qa import MARKER_RE, parse_exchanges, proceedings_qa_records

URL = "https://www.tncc.gov.tw/warehouse/ORCA/r6.pdf"
URL_HASH = hashlib.sha256(URL.encode("utf-8")).hexdigest()

Q1 = "李議員宗翰：請問衛生局長，登革熱防治經費今年編列多少？"
H = "衛生局李局長翠鳳：今年登革熱防治經費編列三千萬元，另有中央補助款一千萬元。"
Q2 = "李議員宗翰：接下來談派出所夜間巡邏，我認為班次不夠，希望能再增加。"
P = "警察局方局長仰寧：夜間巡邏班次會依治安熱點調整，下個月起每晚增加兩班。"

Q_MONITOR = "李議員宗翰：請問市長，路口監視器什麼時候修好？"
MAYOR = "黃市長偉哲：監視器維護由警察局負責，請警察局長向議員詳細說明目前進度。"
P_MONITOR = "警察局方局長仰寧：路口監視器故障部分已報修，預計兩週內修復完畢並向議員回報進度。"
CHAIR = "主席：現在請警察局長向議員說明監視器維修的整體進度。"
THANKS = "李議員宗翰：好，謝謝。"

Q_DUI = "李議員宗翰：請問警察局，酒駕取締今年幾件？"
P_DUI = "警察局方局長仰寧：今年取締酒駕共一千二百件，較去年增加一成。"
P_LONG = ("警察局方局長仰寧：夜間巡邏班次會依治安熱點調整，下個月起每晚增加"
          "兩班，並按月檢討勤務成效向本席報告。")

Q2_BODY = "接下來談派出所夜間巡邏，我認為班次不夠，希望能再增加。"
P_BODY = "夜間巡邏班次會依治安熱點調整，下個月起每晚增加兩班。"


def turns(lines):
    """Turn dicts built the same way parse_exchanges builds them."""
    text = "\n".join(lines)
    matches = list(MARKER_RE.finditer(text))
    built = []
    for index, match in enumerate(matches):
        end = (matches[index + 1].start() if index + 1 < len(matches)
               else len(text))
        body = text[match.end():end]
        if match.group("police") is not None:
            built.append({
                "key": ("police", match.group("police")),
                "speaker": match.group("police"),
                "text": body,
                "index": index,
            })
        elif match.group("sur") is not None:
            name = match.group("sur") + match.group("given")
            built.append({
                "key": ("councilor", name),
                "speaker": name,
                "text": body,
                "index": index,
            })
        else:
            built.append({
                "key": ("other",),
                "speaker": match.group("other"),
                "text": body,
                "index": index,
            })
    return built


class OtherBureauReplyTests(unittest.TestCase):
    def test_answered_question_is_not_paired_with_police_reply(self):
        result = parse_exchanges("\n".join([Q1, H, Q2, P]))
        self.assertEqual(len(result), 1)
        exchange = result[0]
        self.assertEqual(exchange["turn_index"], 0)
        self.assertEqual(exchange["question_excerpt"], Q2_BODY)
        self.assertEqual(exchange["answer_excerpt"], P_BODY)
        self.assertNotIn("登革熱", exchange["question_excerpt"])
        self.assertNotIn("登革熱", exchange["answer_excerpt"])

    def test_only_courtesy_after_boundary_yields_no_record(self):
        retracted = []
        records = proceedings_qa_records(
            ["\n".join([Q1, H, THANKS, P])], URL, retracted=retracted)
        self.assertEqual(records, [])
        self.assertIn("tnn-qa:" + URL_HASH + ":1:0", retracted)

    def test_mayor_handing_same_question_to_police_keeps_pairing(self):
        result = parse_exchanges("\n".join([Q_MONITOR, MAYOR, P_MONITOR]))
        self.assertEqual(len(result), 1)
        self.assertIn("監視器", result[0]["question_excerpt"])
        self.assertIn("監視器", result[0]["answer_excerpt"])

    def test_chair_interjection_is_not_another_official_reply(self):
        result = parse_exchanges(
            "\n".join([Q_MONITOR, CHAIR, THANKS, P_MONITOR]))
        self.assertEqual(len(result), 1)
        self.assertIn("監視器", result[0]["question_excerpt"])
        self.assertIn("監視器", result[0]["answer_excerpt"])

    def test_earlier_police_reply_still_pairs_with_its_question(self):
        result = parse_exchanges(
            "\n".join([Q_DUI, P_DUI, Q1, H, THANKS, P_LONG]))
        self.assertEqual(len(result), 1)
        self.assertIn("酒駕", result[0]["question_excerpt"])
        self.assertIn("酒駕", result[0]["answer_excerpt"])
        self.assertNotIn("登革熱", result[0]["question_excerpt"])
        self.assertNotIn("登革熱", result[0]["answer_excerpt"])

    def test_other_breaks_true_is_unchanged(self):
        built = turns([Q1, H, Q2, P])
        # The other bureau's turn ends the first run.
        self.assertEqual(merge_qa_turns(built[:2], other_breaks=True), [])
        # The second run (Q2 and P) keeps its current output.
        expected = [{
            "councilor": "李宗翰",
            "first_index": 2,
            "question_text": Q2_BODY + "\n",
            "answerer": "警察局方局長仰寧",
            "answer_index": 3,
            "answer_text": P_BODY,
        }]
        self.assertEqual(merge_qa_turns(built[2:], other_breaks=True), expected)
        self.assertEqual(merge_qa_turns(built, other_breaks=True), expected)


if __name__ == "__main__":
    unittest.main()
