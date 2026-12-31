"""Joint Taipei city letters keep only the police bureau's own point."""
import copy
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch

from national.adapters.tpe_dq_qa import TpeDqQaAdapter, qa_source
from national.store import ROOT
from national.tcc_dq import parse_dq_reply

REGISTRY = json.loads((ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))
TPE = next(s for s in REGISTRY["sources"] if s["national_source_id"] == "N-COUNCIL-TPE")

EMPTY_PAGE = "<html></html>"
REPLY_PREFIX = "https://gaz.tcc.gov.tw/pdf/docReply.html?rid="
POLICE_QUOTE = "本府警察局持續強化艋舺公園秩序維護。"
# What an earlier parser stored for the joint letter: the police sentence
# plus the 環境保護局 sentence that followed it.
STALE_QUOTE = ("本府警察局持續強化艋舺公園秩序維護。"
               "本府環境保護局每日清掃周邊環境。")

DOC_SOCIAL = "府授社工1150159142號"
DOC_HEALTH = "府授衛食藥1150159606號"
DOC_POLICE = "府授警督1150148495號"

JOINT_BODY = ("說明：一、復貴會115年12月14日議詢警字第11508001210號函。"
              "二、本府社會局每週派社工訪視。"
              "三、本府警察局持續強化艋舺公園秩序維護。"
              "四、本府環境保護局每日清掃周邊環境。")
COOPERATE_BODY = "說明：一、本府衛生局會同警察局辦理聯合稽查。"


def page(doc, body):
    return ("<section class='cp'><div id='htitle'>臺北市政府 " + doc
            + "函答覆</div><div class='cptable'>" + body + "</div></section>")


def reply_url(rid):
    return REPLY_PREFIX + str(rid)


def stored_row(outcome):
    return {"title": "某議員問警察局：艋舺公園秩序",
            "case_number": "書面質詢 第14屆第6次定期大會",
            "event_date": "2026-12-01",
            "proposer": "某議員",
            "outcome": outcome}


class JointLetterQuoteTests(unittest.TestCase):
    def test_police_point_drops_following_bureaus(self):
        result = parse_dq_reply(page(DOC_SOCIAL, JOINT_BODY))
        self.assertTrue(result["is_police"])
        self.assertEqual(result["excerpt"], POLICE_QUOTE)

    def test_next_bureau_sentence_ends_quote(self):
        body = ("說明：一、本府警察局已加強巡邏。"
                "本府環保局每日清掃周邊環境。")
        result = parse_dq_reply(page(DOC_SOCIAL, body))
        self.assertTrue(result["is_police"])
        self.assertEqual(result["excerpt"], "本府警察局已加強巡邏。")

    def test_cooperation_mentions_are_not_police_replies(self):
        for body in (
            "說明：一、本府衛生局會同警察局辦理聯合稽查。",
            "說明：一、本府衛生局會同本府警察局依規定稽查。",
            "說明：一、本府衛生局函請警察局加強巡邏。",
            "說明：一、本府衛生局配合警察局辦理稽查。",
        ):
            with self.subTest(body=body):
                self.assertFalse(
                    parse_dq_reply(page(DOC_HEALTH, body))["is_police"])

    def test_real_police_point_after_cooperation_mention(self):
        body = ("說明：一、本府衛生局會同警察局辦理聯合稽查。"
                "二、本府警察局已加強巡邏。")
        result = parse_dq_reply(page(DOC_HEALTH, body))
        self.assertTrue(result["is_police"])
        self.assertEqual(result["excerpt"], "本府警察局已加強巡邏。")

    def test_inner_numeral_is_not_a_point_marker(self):
        body = ("說明：一、本府警察局已通報萬華第一、二分局加強巡邏。"
                "二、本府衛生局辦理抽驗。")
        result = parse_dq_reply(page(DOC_HEALTH, body))
        self.assertTrue(result["is_police"])
        self.assertEqual(result["excerpt"],
                         "本府警察局已通報萬華第一、二分局加強巡邏。")

    def test_sub_items_stay_in_the_quote(self):
        body = ("說明：一、本府警察局辦理情形如下：（一）加強巡邏。"
                "（二）設置巡邏箱。二、本府衛生局辦理抽驗。")
        result = parse_dq_reply(page(DOC_HEALTH, body))
        self.assertTrue(result["is_police"])
        self.assertIn("設置巡邏箱", result["excerpt"])
        self.assertNotIn("衛生局", result["excerpt"])

    def test_police_letter_is_unchanged(self):
        body = "說明：一、旨揭路口已加派警力。二、持續辦理。"
        result = parse_dq_reply(page(DOC_POLICE, body))
        self.assertTrue(result["is_police"])
        self.assertIn("持續辦理", result["excerpt"])


class JointLetterRereadTests(unittest.TestCase):
    def make_adapter(self, stored_ids, stored_rows, bodies):
        source = qa_source(copy.deepcopy(TPE))
        adapter = TpeDqQaAdapter(
            source, session=Mock(headers={}),
            today=date.fromordinal(700000),
            stored_ids=stored_ids, stored_rows=stored_rows)

        def respond(url, **kw):
            return Mock(content=bodies.get(url, EMPTY_PAGE).encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter

    def test_stale_joint_quote_corrected_and_cooperation_row_retracted(self):
        corrected_id = "tpe-dq-qa:7"
        retracted_id = "tpe-dq-qa:14"
        source, adapter = self.make_adapter(
            stored_ids=[corrected_id, retracted_id],
            stored_rows={corrected_id: stored_row(STALE_QUOTE),
                         retracted_id: stored_row(
                             "本府衛生局會同警察局辦理聯合稽查。")},
            bodies={reply_url(7): page(DOC_SOCIAL, JOINT_BODY),
                    reply_url(14): page(DOC_HEALTH, COOPERATE_BODY)})
        records, _ = adapter.fetch(source, None)
        found = [record for record in records
                 if record["external_id"] == corrected_id]
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0]["outcome"], POLICE_QUOTE)
        self.assertIn(retracted_id, adapter.retracted_ids)


if __name__ == "__main__":
    unittest.main()
