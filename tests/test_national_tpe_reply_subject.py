"""Only a clause whose subject is the police bureau counts as a police reply."""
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

DOC_HEALTH = "府授衛食藥1150159606號"
DOC_POLICE = "府授警督1150148495號"

OTHER_BUREAU_POINTS = (
    "本府衛生局辦理疫苗接種，必要時請警察局派員維持秩序。",
    "本府市場處已將攤商造冊送警察局辦理。",
    "本府消防局辦理消防競賽，並由警察局協助交通管制。",
    "本府衛生局獎勵醫院與警察局辦理聯防演練。",
    "本府衛生局、警察局依分工辦理聯合稽查。",
)
POLICE_SUBJECT_POINTS = (
    "本府警察局已加強巡邏。",
    "針對違規停車部分本府警察局已加強取締。",
    "有關違規停車一節，本府警察局將加強取締。",
    "115年1月至10月本府警察局已取締300件。",
    "目前本府警察局已加強巡邏。",
)
MARKET_LIST = "本府市場處已將攤商造冊送警察局辦理。"
POLICE_POINT = "本府警察局已加強巡邏。"


def page(doc, body):
    return ("<section class='cp'><div id='htitle'>臺北市政府 " + doc
            + "函答覆</div><div class='cptable'>" + body + "</div></section>")


def reply_url(rid):
    return REPLY_PREFIX + str(rid)


def stored_row(outcome):
    return {"title": "某議員問警察局：加強巡邏",
            "case_number": "書面質詢 第14屆第6次定期大會",
            "event_date": "2026-12-01",
            "proposer": "某議員",
            "outcome": outcome}


class ReplySubjectTests(unittest.TestCase):
    def test_other_bureau_letters_mentioning_police(self):
        for point in OTHER_BUREAU_POINTS:
            with self.subTest(point=point):
                result = parse_dq_reply(page(DOC_HEALTH, "說明：一、" + point))
                self.assertFalse(result["is_police"])

    def test_police_subject_points(self):
        for point in POLICE_SUBJECT_POINTS:
            with self.subTest(point=point):
                result = parse_dq_reply(page(DOC_HEALTH, "說明：一、" + point))
                self.assertTrue(result["is_police"])
                self.assertTrue(result["excerpt"].startswith("本府警察局"))

    def test_full_city_government_name_is_police_subject(self):
        result = parse_dq_reply(
            page(DOC_HEALTH, "說明：一、臺北市政府警察局已加強巡邏。"))
        self.assertTrue(result["is_police"])

    def test_police_point_found_after_other_bureau_mention(self):
        body = "說明：一、" + MARKET_LIST + "二、" + POLICE_POINT
        result = parse_dq_reply(page(DOC_HEALTH, body))
        self.assertTrue(result["is_police"])
        self.assertEqual(result["excerpt"], POLICE_POINT)

    def test_police_doc_number_keeps_market_list_mention(self):
        result = parse_dq_reply(page(DOC_POLICE, "說明：一、" + MARKET_LIST))
        self.assertTrue(result["is_police"])


class ReplySubjectRereadTests(unittest.TestCase):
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

    def test_other_bureau_letter_is_withdrawn_on_reread(self):
        source, adapter = self.make_adapter(
            stored_ids=["tpe-dq-qa:7", "tpe-dq-qa:14"],
            stored_rows={"tpe-dq-qa:7": stored_row(MARKET_LIST),
                         "tpe-dq-qa:14": stored_row(POLICE_POINT)},
            bodies={reply_url(7): page(DOC_HEALTH, "說明：一、" + MARKET_LIST),
                    reply_url(14): page(DOC_HEALTH, "說明：一、" + POLICE_POINT)})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(adapter.retracted_ids, ["tpe-dq-qa:7"])
        self.assertFalse(any(record["external_id"] == "tpe-dq-qa:7"
                             for record in records))


if __name__ == "__main__":
    unittest.main()
