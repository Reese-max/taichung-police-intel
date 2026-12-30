"""A police reply pairs only with a question the councilor asked before it:
thanks-only closings such as 好，謝謝局長。 are not questions, and a reply
whose run holds no earlier question yields nothing and is dropped."""
import unittest

from national import tao_qa, tnn_qa
from national.txg_qa import pair_police_exchanges

STATEMENT = "本席先肯定員警同仁這段時間的辛苦，也很關心地方治安的狀況。"
SAFETY_REPLY = "謝謝議員的肯定，本局會持續加強治安維護工作，並規劃各項掃蕩專案勤務，確保市民安全。"
DORM_QUESTION = "請問警察局，豐原分局的宿舍什麼時候可以蓋好？"
DORM_REPLY = "宿舍工程預定明年六月完工，之後會協助同仁搬遷。"
DORM_REPLY_LONG = "宿舍工程預定明年六月完工，之後會協助同仁搬遷，另外也會整修舊有的寢室與衛浴設備。"


def txg(*contents):
    """Paragraphs alternating 陳議員淑華 / 警察局局長 from ordinal 0."""
    speakers = ("陳議員淑華", "警察局局長")
    return [
        {
            "ordinal": ordinal,
            "speaker": speakers[ordinal % 2],
            "content": content,
        }
        for ordinal, content in enumerate(contents)
    ]


class QuestionBeforeReplyTests(unittest.TestCase):
    def test_reply_with_question_before_it_wins_over_longer_reply(self):
        exchanges = pair_police_exchanges(
            txg(STATEMENT, SAFETY_REPLY, DORM_QUESTION, DORM_REPLY))
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(exchanges[0]["question_excerpt"], DORM_QUESTION)
        self.assertEqual(exchanges[0]["answer_excerpt"], DORM_REPLY)
        self.assertEqual(exchanges[0]["question_ordinal"], 0)
        self.assertEqual(exchanges[0]["answer_ordinal"], 3)

    def test_statement_before_reply_pairs_when_later_turn_is_courtesy(self):
        exchanges = pair_police_exchanges(
            txg(STATEMENT, SAFETY_REPLY, DORM_QUESTION, "好。"))
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(exchanges[0]["question_excerpt"], STATEMENT)
        self.assertEqual(exchanges[0]["answer_excerpt"], SAFETY_REPLY)

    def test_reply_with_only_a_later_question_is_dropped(self):
        dropped = []
        exchanges = pair_police_exchanges(
            txg("謝謝主席。", SAFETY_REPLY, DORM_QUESTION, "好。"),
            dropped=dropped)
        self.assertEqual(exchanges, [])
        self.assertEqual(dropped, [0])

    def test_thanks_closing_is_not_a_question(self):
        exchanges = pair_police_exchanges(
            txg(DORM_QUESTION, DORM_REPLY, "好，謝謝局長。", DORM_REPLY_LONG))
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(exchanges[0]["question_excerpt"], DORM_QUESTION)
        self.assertEqual(exchanges[0]["answer_excerpt"], DORM_REPLY_LONG)

    def test_nearest_earlier_substantive_block_wins(self):
        exchanges = pair_police_exchanges(txg(
            "本席先談社區治安會議，希望里長們都能一起來參加。",
            "是，謝謝議員。",
            "接下來談義警隊的夜間協勤，本席認為人數還不夠，希望能再增加。",
            "義警協勤人數會逐步增加，本局也會編列裝備與保險費用。"))
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(
            exchanges[0]["question_excerpt"],
            "接下來談義警隊的夜間協勤，本席認為人數還不夠，希望能再增加。")

    def test_short_opening_block_is_kept(self):
        exchanges = pair_police_exchanges(txg(
            "監視器案。",
            "路口監視器今年增設二百支，明年續編預算汰換老舊鏡頭。",
            "謝謝局長。"))
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(exchanges[0]["question_excerpt"], "監視器案。")

    def test_taoyuan_parse_exchanges(self):
        text = "\n".join([
            "陳議員雅倫問：" + STATEMENT,
            "廖警察局長答：" + SAFETY_REPLY,
            "再問：" + DORM_QUESTION,
            "廖警察局長答：" + DORM_REPLY,
        ])
        exchanges = tao_qa.parse_exchanges(text)
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(exchanges[0]["question_excerpt"], DORM_QUESTION)
        self.assertEqual(exchanges[0]["answer_excerpt"], DORM_REPLY)

    def test_tainan_parse_exchanges(self):
        text = "\n".join([
            "王議員小明：" + STATEMENT,
            "警察局林局長大華：" + SAFETY_REPLY,
            "主席：請繼續。",
            "王議員小明：" + DORM_QUESTION,
            "警察局林局長大華：" + DORM_REPLY,
        ])
        exchanges = tnn_qa.parse_exchanges(text)
        self.assertEqual(len(exchanges), 1)
        self.assertEqual(exchanges[0]["question_excerpt"], DORM_QUESTION)
        self.assertEqual(exchanges[0]["answer_excerpt"], DORM_REPLY)


if __name__ == "__main__":
    unittest.main()
