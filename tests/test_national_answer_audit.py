"""Offline tests for the read-only national answer audit."""
import contextlib
import importlib.util
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from national.answer_audit import (
    agency_verdict, audit_record, choose_sample, clean_quote, compact,
    read_documents, roc_date, tao_document, tnn_document, tpe_document,
    txg_document)

ROOT = Path(__file__).resolve().parents[1]


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_answer_audit_cli", ROOT / "scripts/national-answer-audit.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def kinds(findings):
    return [finding["kind"] for finding in findings]


def txg_detail():
    return {
        "date": "中華民國115年08月31日星期一",
        "proceedingContents": [
            {"seq": 1, "speaker": {"name": "吳議員佩芸"}, "isDeleted": False,
             "content": "請問警察局長科技執法路口的選址原則？"},
            {"seq": 2, "speaker": {"name": "警察局吳局長敬田"},
             "isDeleted": False,
             "content": "路口的選址依事故數據與地方反映辦理。"},
            {"seq": 3, "speaker": {"name": "環境保護局陳局長宏益"},
             "isDeleted": False,
             "content": "空品監測站的位置由本局評估。"},
        ],
    }


def txg_record(outcome, event_date="2026-08-31",
               question="請問警察局長科技執法路口的選址原則？"):
    return {"kind": "council_qa",
            "external_id": "txg-qa:e16e3e7e-1b8e-43a7-b523-823f40467450:7",
            "title": "吳佩芸議員問警察局：" + question,
            "event_date": event_date, "outcome": outcome,
            "official_url": "https://yishi.tccc.gov.tw/meeting-records/"
                            "e16e3e7e-1b8e-43a7-b523-823f40467450"}


REPLY_POLICE = (
    '<section class="cp"><div id="htitle">臺北市政府 函 '
    '民國115年12月21日府授警督字第1150000001號</div>'
    '<div class="cptable">主旨：有關警察勤務人力案，復如說明。</div></section>')
REPLY_HEALTH = (
    '<section class="cp"><div id="htitle">臺北市政府 函 '
    '民國115年12月20日府授衛食藥1150159606號</div>'
    '<div class="cptable">說明：一、本府衛生局辦理抽驗。</div></section>')
REPLY_HEALTH_POLICE_ITEM = (
    '<section class="cp"><div id="htitle">臺北市政府 函 '
    '民國115年12月20日府授衛食藥1150159606號</div>'
    '<div class="cptable">說明：一、本府警察局協助查緝。</div></section>')


def tpe_record(outcome, event_date="2026-12-01"):
    return {"kind": "council_qa", "external_id": "tpe-dq-qa:26058",
            "title": "王閔生議員問警察局：警察勤務人力",
            "event_date": event_date, "outcome": outcome,
            "official_url": "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=26058"}


class TextHelperTests(unittest.TestCase):
    def test_compact_removes_full_width_space(self):
        self.assertEqual(compact("a　b\t c\n"), "abc")

    def test_clean_quote_strips_ellipsis_and_labels(self):
        self.assertEqual(clean_quote("…主旨：說明：內容…"), "內容")

    def test_roc_date(self):
        self.assertEqual(roc_date("民國 115 年 08 月 31 日"), "2026-08-31")
        self.assertEqual(roc_date("中華民國115年08月31日星期一"), "2026-08-31")
        self.assertEqual(roc_date("115 年 9 月 3 日"), "2026-09-03")
        self.assertIsNone(roc_date("民國 115 年 13 月 01 日"))
        self.assertIsNone(roc_date("沒有日期"))

    def test_agency_verdict(self):
        self.assertEqual(agency_verdict("警察局吳局長敬田"), "police")
        self.assertEqual(agency_verdict("廖警察局長"), "police")
        self.assertEqual(agency_verdict("環境保護局陳局長宏益"), "other")
        self.assertEqual(agency_verdict("交通局長"), "other")
        self.assertEqual(agency_verdict("再"), "other")
        self.assertEqual(agency_verdict("陳議員雅倫"), "other")
        self.assertEqual(agency_verdict(""), "unknown")
        self.assertEqual(agency_verdict(None), "unknown")
        self.assertEqual(agency_verdict("某專員"), "unknown")


class TaichungDocumentTests(unittest.TestCase):
    def test_police_paragraph_is_fine(self):
        findings = audit_record(
            txg_record("路口的選址依事故數據與地方反映辦理。"),
            txg_document(txg_detail()))
        self.assertEqual(findings, [])

    def test_other_bureau_paragraph_is_wrong_agency(self):
        findings = audit_record(
            txg_record("空品監測站的位置由本局評估。"),
            txg_document(txg_detail()))
        self.assertEqual(kinds(findings), ["wrong_agency"])
        self.assertEqual(findings[0]["detail"], "環境保護局陳局長宏益")

    def test_wrong_stored_date_is_date_mismatch(self):
        findings = audit_record(
            txg_record("路口的選址依事故數據與地方反映辦理。",
                       event_date="2026-08-30"),
            txg_document(txg_detail()))
        self.assertEqual(kinds(findings), ["date_mismatch"])
        self.assertEqual(findings[0]["detail"], "2026-08-30 vs 2026-08-31")

    def test_missing_quote_is_quote_not_found(self):
        findings = audit_record(
            txg_record("原文沒有這一段答復。"), txg_document(txg_detail()))
        self.assertEqual(kinds(findings), ["quote_not_found"])

    def test_answer_split_over_two_paragraphs_is_found(self):
        detail = txg_detail()
        detail["proceedingContents"] = [
            {"seq": 1, "speaker": {"name": "吳議員佩芸"}, "isDeleted": False,
             "content": "請問警察局長科技執法路口的選址原則？"},
            {"seq": 2, "speaker": {"name": "警察局吳局長敬田"},
             "isDeleted": False,
             "content": "路口的選址依事故數據"},
            {"seq": 3, "speaker": {"name": "警察局吳局長敬田"},
             "isDeleted": False,
             "content": "與地方反映辦理，滾動檢討。"},
        ]
        record = txg_record("路口的選址依事故數據與地方反映辦理，滾動檢討。…")
        self.assertEqual(audit_record(record, txg_document(detail)), [])


class TaipeiDocumentTests(unittest.TestCase):
    def test_police_doc_number_is_fine(self):
        findings = audit_record(
            tpe_record("有關警察勤務人力案，復如說明。"),
            tpe_document(REPLY_POLICE))
        self.assertEqual(findings, [])

    def test_health_doc_item_is_wrong_agency(self):
        findings = audit_record(
            tpe_record("本府衛生局辦理抽驗。"), tpe_document(REPLY_HEALTH))
        self.assertEqual(kinds(findings), ["wrong_agency"])
        self.assertIn("衛食藥", findings[0]["detail"])

    def test_health_doc_item_naming_police_needs_review(self):
        findings = audit_record(
            tpe_record("本府警察局協助查緝。"),
            tpe_document(REPLY_HEALTH_POLICE_ITEM))
        self.assertEqual(kinds(findings), ["needs_review"])

    def test_question_date_after_reply_date_is_mismatch(self):
        findings = audit_record(
            tpe_record("有關警察勤務人力案，復如說明。",
                       event_date="2026-12-25"),
            tpe_document(REPLY_POLICE))
        self.assertEqual(kinds(findings), ["date_mismatch"])
        self.assertEqual(findings[0]["detail"], "2026-12-25 vs 2026-12-21")


class TaoyuanDocumentTests(unittest.TestCase):
    RAW = ("(二十)警察局（115 年 9 月 3 日）\n"
           "陳議員雅倫問：請問警察局的預算編列？\n"
           "廖警察局長答：預算依法定程序編列。\n"
           "再問：交通違規的取締原則？\n"
           "交通局長答：由本局提供數據。")

    def tao_record(self, outcome, question="請問警察局的預算編列？"):
        return {"kind": "council_qa",
                "external_id": "tao-qa:" + "0" * 64 + ":3",
                "title": "陳雅倫議員問警察局：" + question,
                "event_date": "2026-09-03", "outcome": outcome,
                "official_url": "https://www.tycc.gov.tw/upload/41/x.pdf"}

    def test_police_answer_is_fine(self):
        findings = audit_record(self.tao_record("預算依法定程序編列。"),
                                tao_document(self.RAW))
        self.assertEqual(findings, [])

    def test_traffic_bureau_answer_is_wrong_agency(self):
        record = self.tao_record("由本局提供數據。",
                                 question="交通違規的取締原則？")
        findings = audit_record(record, tao_document(self.RAW))
        self.assertEqual(kinds(findings), ["wrong_agency"])
        self.assertEqual(findings[0]["detail"], "交通局長")


class TainanDocumentTests(unittest.TestCase):
    PAGES = [
        "臺南市議會第4屆第6次定期會議事錄\n"
        "時　間：中華民國114 年12 月01 日\n"
        "主席：宣布開會。",
        "陳議員雅倫：請問警察局科長缺額情形？\n"
        "警察局科長：科長答復內容。\n"
        "時　間：中華民國114 年12 月02 日\n"
        "下一場內容。",
    ]

    def test_answer_dated_by_earlier_page_not_later_line(self):
        document = tnn_document(self.PAGES, 2)
        record = {"kind": "council_qa",
                  "external_id": "tnn-qa:" + "0" * 64 + ":2:1",
                  "title": "陳雅倫議員問警察局：請問警察局科長缺額情形？",
                  "event_date": "2025-12-02", "outcome": "科長答復內容。",
                  "official_url": "https://www.tncc.gov.tw/x.pdf#page=2"}
        findings = audit_record(record, document)
        self.assertEqual(kinds(findings), ["date_mismatch"])
        self.assertEqual(findings[0]["detail"], "2025-12-02 vs 2025-12-01")

    def test_answer_dated_2025_12_01_is_fine(self):
        document = tnn_document(self.PAGES, 2)
        record = {"kind": "council_qa",
                  "external_id": "tnn-qa:" + "0" * 64 + ":2:1",
                  "title": "陳雅倫議員問警察局：請問警察局科長缺額情形？",
                  "event_date": "2025-12-01", "outcome": "科長答復內容。",
                  "official_url": "https://www.tncc.gov.tw/x.pdf#page=2"}
        self.assertEqual(audit_record(record, document), [])


class ChooseSampleTests(unittest.TestCase):
    def test_deterministic_and_bounded(self):
        records = [{"external_id": "tao-qa:%03d" % i,
                    "official_url": "https://www.tycc.gov.tw/p%d.pdf#page=%d"
                                    % (i % 5, i)}
                   for i in range(20)]
        first = choose_sample(records, 5, 42, max_documents=2)
        second = choose_sample(records, 5, 42, max_documents=2)
        self.assertEqual(first, second)
        self.assertLessEqual(len(first), 5)
        documents = {r["official_url"].split("#", 1)[0] for r in first}
        self.assertLessEqual(len(documents), 2)

    def test_without_max_documents(self):
        records = [{"external_id": "txg-qa:u:%d" % i, "official_url": "u%d" % i}
                   for i in range(10)]
        self.assertEqual(choose_sample(records, 4, 7),
                         choose_sample(records, 4, 7))
        self.assertEqual(len(choose_sample(records, 4, 7)), 4)
        self.assertEqual(len(choose_sample(records, 40, 7)), 10)


class ReadDocumentsTests(unittest.TestCase):
    def test_failed_fetch_marks_only_its_records(self):
        records = [
            {"external_id": "tpe-dq-qa:1", "outcome": "x",
             "official_url": "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=1"},
            {"external_id": "tpe-dq-qa:2", "outcome": "y",
             "official_url": "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=2"},
        ]
        adapter = Mock()
        adapter.MAX_BYTES = 4 * 1024 * 1024
        adapter.response.side_effect = [
            Mock(content=REPLY_POLICE.encode("utf-8")),
            RuntimeError("boom"),
        ]
        results = list(read_documents("N-COUNCIL-TPE-QA", records, adapter))
        self.assertEqual(len(results), 2)
        self.assertIsNotNone(results[0][1])
        self.assertEqual(results[1], (records[1], None, "RuntimeError"))

    def test_fetch_once_per_document(self):
        records = [
            {"external_id": "tnn-qa:u:1:0", "outcome": "x",
             "official_url": "https://www.tncc.gov.tw/x.pdf#page=1"},
            {"external_id": "tnn-qa:u:2:0", "outcome": "y",
             "official_url": "https://www.tncc.gov.tw/x.pdf#page=2"},
        ]
        adapter = Mock()
        adapter.PDF_MAX_BYTES = 1024
        adapter.response.side_effect = RuntimeError("down")
        results = list(read_documents("N-COUNCIL-TNN-QA", records, adapter))
        self.assertEqual(adapter.response.call_count, 1)
        self.assertEqual([r[2] for r in results],
                         ["RuntimeError", "RuntimeError"])


class CliTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()
        self.document = txg_document(txg_detail())
        self.good = {"id": 11, "kind": "council_qa",
                     "external_id": "txg-qa:e16e3e7e-1b8e-43a7-b523-823f40467450:7",
                     "jurisdiction": "臺中市",
                     "title": "吳佩芸議員問警察局：請問警察局長科技執法路口的選址原則？",
                     "event_date": "2026-08-31",
                     "outcome": "路口的選址依事故數據與地方反映辦理。",
                     "official_url": "https://yishi.tccc.gov.tw/meeting-records/e16e3e7e-1b8e-43a7-b523-823f40467450"}
        self.bad = dict(self.good, id=12,
                        external_id="txg-qa:e16e3e7e-1b8e-43a7-b523-823f40467450:9",
                        outcome="空品監測站的位置由本局評估。")
        self.no_reply = dict(self.good, id=13, outcome=None,
                             external_id="txg-qa:e16e3e7e-1b8e-43a7-b523-823f40467450:11")

    def run_cli(self, argv, gateway_payloads, documents=None):
        pages = list(gateway_payloads)

        def gateway_get(gateway_url, params):
            item = pages.pop(0)
            if isinstance(item, Exception):
                raise item
            return item

        read_documents = Mock(
            side_effect=lambda source_id, records, adapter:
            [(r, documents, None) for r in records])
        out = io.StringIO()
        with patch.object(self.cli, "gateway_get", side_effect=gateway_get), \
                patch("national.answer_audit.read_documents", read_documents), \
                patch.object(self.cli.time, "sleep"), \
                contextlib.redirect_stdout(out):
            code = self.cli.main(argv)
        return code, out.getvalue(), read_documents

    def test_main_writes_report_and_returns_zero_with_findings(self):
        payloads = [{"records": [self.good, self.bad, self.no_reply],
                     "next_cursor": None}] + [
                        {"records": [], "next_cursor": None} for _ in range(5)]
        with tempfile.TemporaryDirectory() as tmp:
            out_path = Path(tmp) / "report.json"
            code, stdout, read_documents = self.run_cli(
                ["--gateway-url", "https://gw.example",
                 "--seed", "1", "--out", str(out_path)],
                payloads, self.document)
            report = json.loads(out_path.read_text(encoding="utf-8"))
        self.assertEqual(code, 0)
        self.assertEqual(report["seed"], 1)
        self.assertEqual(len(report["cities"]), 6)
        txg = report["cities"][0]
        self.assertEqual(txg["jurisdiction"], "臺中市")
        self.assertEqual(txg["source_id"], "N-COUNCIL-TXG-QA")
        self.assertEqual((txg["stored"], txg["with_reply"], txg["sampled"]),
                         (3, 2, 2))
        self.assertEqual(txg["checked"], 2)
        self.assertEqual(txg["counts"], {"wrong_agency": 1})
        self.assertEqual(txg["findings"],
                         [{"kind": "wrong_agency", "id": 12,
                           "external_id": self.bad["external_id"],
                           "official_url": self.bad["official_url"],
                           "detail": "環境保護局陳局長宏益"}])
        nwt = next(c for c in report["cities"]
                   if c["jurisdiction"] == "新北市")
        self.assertEqual(nwt["unsupported"], 0)
        self.assertIn("臺中市", stdout)

    def test_main_returns_one_when_every_gateway_read_fails(self):
        code, _, _ = self.run_cli(
            ["--gateway-url", "https://gw.example", "--city", "txg"],
            [RuntimeError("down")])
        self.assertEqual(code, 1)

    def test_records_without_outcome_are_not_audited(self):
        payloads = [{"records": [self.no_reply], "next_cursor": None}]
        with tempfile.TemporaryDirectory() as tmp:
            out_path = Path(tmp) / "report.json"
            code, _, read_documents = self.run_cli(
                ["--gateway-url", "https://gw.example",
                 "--city", "txg", "--out", str(out_path)],
                payloads, self.document)
            report = json.loads(out_path.read_text(encoding="utf-8"))
        self.assertEqual(code, 0)
        txg = report["cities"][0]
        self.assertEqual((txg["stored"], txg["with_reply"]), (1, 0))
        read_documents.assert_not_called()


if __name__ == "__main__":
    unittest.main()
