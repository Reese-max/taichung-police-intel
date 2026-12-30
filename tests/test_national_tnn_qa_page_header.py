"""Tainan proceedings page furniture (meeting title + page number) must not be
stored as a police answer, and stored header-only answers are retracted."""
import contextlib
import copy
import importlib.util
import io
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.tnn_qa import TnnQaAdapter, qa_source
from national.loader import load
from national.store import ROOT, SqliteStore, sql_value
from national.tnn_qa import (is_page_furniture_answer, parse_exchanges,
                             proceedings_qa_records, strip_page_furniture)

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
TNN = SOURCES["N-COUNCIL-TNN"]

PDF_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r6.pdf"
QUESTION = "李議員小明：請問警察局，派出所警力不足要怎麼補？"
ANSWERER = "警察局林局長大華："
HEADER = "臺南市議會第4屆第6次定期會議事錄"
REAL_ANSWER = "本分局將增加警力配置，並補足派出所缺額人力。"

LIST_PAGE = """<html><body><table><tbody>
<tr><td>2026/6/30</td><td>臺南市議會第4屆第6次定期會議事錄</td>
<td><a href="warehouse/ORCA/r6.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
</tbody></table></body></html>"""

REAL_PAGE = "\n".join([QUESTION, ANSWERER + REAL_ANSWER, HEADER, "2744"])


def page_with(answer_line, header_line, number_line):
    return "\n".join(
        part for part in [QUESTION, answer_line, header_line, number_line]
        if part is not None)


class StripPageFurnitureTests(unittest.TestCase):
    def test_header_and_page_number_lines_are_blanked(self):
        text = page_with(ANSWERER, HEADER, "2744")
        self.assertEqual(
            strip_page_furniture(text), QUESTION + "\n" + ANSWERER + "\n\n")

    def test_spaced_header_line_is_blanked(self):
        spaced = "臺南市議會第 4 屆第 6 次定期會議事錄　2745"
        self.assertEqual(strip_page_furniture(spaced), "")

    def test_full_width_digits_are_blanked(self):
        line = "臺南市議會第４屆第６次定期會議事錄　２７４５"
        self.assertEqual(strip_page_furniture(line), "")
        self.assertEqual(strip_page_furniture("２７４５"), "")

    def test_other_furniture_shapes(self):
        self.assertEqual(strip_page_furniture("2745 臺南市議會第4屆第6次定期會議事錄"), "")
        self.assertEqual(strip_page_furniture("台南市議會第4屆第10次臨時會議事錄"), "")
        self.assertEqual(strip_page_furniture("第4屆第6次定期大會會議紀錄"), "")
        self.assertEqual(strip_page_furniture("-2744-"), "")
        self.assertEqual(strip_page_furniture("第 2744 頁"), "")

    def test_non_text_raises(self):
        with self.assertRaises(ValueError):
            strip_page_furniture(None)


class ParseExchangesTests(unittest.TestCase):
    def test_header_only_answer_yields_nothing(self):
        text = page_with(ANSWERER, HEADER, "2744")
        self.assertEqual(parse_exchanges(text), [])
        self.assertEqual(proceedings_qa_records([text], PDF_URL), [])

    def test_spaced_header_only_answer_yields_nothing(self):
        text = page_with(ANSWERER,
                         "臺南市議會第 4 屆第 6 次定期會議事錄　2745", None)
        self.assertEqual(parse_exchanges(text), [])
        self.assertEqual(proceedings_qa_records([text], PDF_URL), [])

    def test_full_width_header_only_answer_yields_nothing(self):
        text = page_with(ANSWERER,
                         "臺南市議會第４屆第６次定期會議事錄　２７４５", None)
        self.assertEqual(parse_exchanges(text), [])
        self.assertEqual(proceedings_qa_records([text], PDF_URL), [])

    def test_real_answer_kept_and_header_dropped(self):
        result = parse_exchanges(REAL_PAGE)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["answer_excerpt"], REAL_ANSWER)
        self.assertEqual(result[0]["turn_index"], 0)
        self.assertNotIn("臺南市議會", result[0]["answer_excerpt"])
        self.assertNotIn("2744", result[0]["answer_excerpt"])

    def test_later_header_only_turn_keeps_real_answer(self):
        text = "\n".join([
            QUESTION,
            ANSWERER + REAL_ANSWER,
            "李議員小明：還有補充嗎？",
            ANSWERER,
            HEADER,
            "2744",
        ])
        result = parse_exchanges(text)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["answer_excerpt"], REAL_ANSWER)

    def test_title_mentioned_inside_a_sentence_is_unchanged(self):
        answer = "本分局於臺南市議會第4屆第6次定期會中已說明警力配置規劃。"
        text = QUESTION + "\n" + ANSWERER + answer
        result = parse_exchanges(text)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["answer_excerpt"], answer)


class IsPageFurnitureAnswerTests(unittest.TestCase):
    def test_true_for_title_with_page_number(self):
        self.assertTrue(
            is_page_furniture_answer("臺南市議會第4屆第6次定期會議事錄 2744"))

    def test_true_for_leading_text_under_threshold(self):
        self.assertTrue(
            is_page_furniture_answer("好。臺南市議會第4屆第6次定期會議事錄 2744"))

    def test_true_for_bare_page_number(self):
        self.assertTrue(is_page_furniture_answer("2744"))

    def test_false_for_short_real_answer(self):
        self.assertFalse(is_page_furniture_answer("會再檢討。"))

    def test_false_for_blank_values(self):
        self.assertFalse(is_page_furniture_answer(None))
        self.assertFalse(is_page_furniture_answer(""))
        self.assertFalse(is_page_furniture_answer("   "))

    def test_false_when_real_answer_precedes_title(self):
        self.assertFalse(
            is_page_furniture_answer(REAL_ANSWER + HEADER))


class RetractEndToEndTests(unittest.TestCase):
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
        for external_id, outcome in rows:
            statements.append(
                "INSERT INTO records (source_id,kind,external_id,title,"
                "official_url,fetched_at,content_sha256,rights_class,outcome)"
                " VALUES (" + sql_value(self.source["national_source_id"])
                + ",'council_qa'," + sql_value(external_id)
                + ",'t','https://www.tncc.gov.tw/pdf/x','f','h','c',"
                + sql_value(outcome) + ");")
        self.store.execute_batch("\n".join(statements))

    def test_header_only_stored_record_is_deleted(self):
        self.seed(
            ("tnn-qa:aaaa:1:0", "臺南市議會第4屆第6次定期會議事錄 2744"),
            ("tnn-qa:bbbb:2:0", REAL_ANSWER),
            ("tnn-qa:cccc:3:0", None))
        stored = self.store.stored_outcomes(
            self.source["national_source_id"])
        self.assertEqual(
            stored,
            [("tnn-qa:aaaa:1:0", "臺南市議會第4屆第6次定期會議事錄 2744"),
             ("tnn-qa:bbbb:2:0", REAL_ANSWER),
             ("tnn-qa:cccc:3:0", None)])
        adapter = TnnQaAdapter(
            self.source, session=Mock(headers={}), stored_outcomes=stored)

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
            return Mock(content=LIST_PAGE.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        with patch("national.adapters.tnn_qa.pdf_pages",
                   return_value=[REAL_PAGE]):
            result = load(self.store, self.source, adapter,
                          runner=self.source["runner"])
        self.assertEqual(result["status"], "OK")
        self.assertEqual(result["deleted"], 1)
        self.assertIn("TNN QA stored check: 3 stored, 1 page header only",
                      result["warnings"])
        remaining = self.store.external_ids(
            self.source["national_source_id"])
        self.assertNotIn("tnn-qa:aaaa:1:0", remaining)
        self.assertIn("tnn-qa:bbbb:2:0", remaining)
        self.assertIn("tnn-qa:cccc:3:0", remaining)


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_tnn_qa_page_header", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncStoredOutcomesTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()
        self.store = SqliteStore(":memory:")
        self.addCleanup(self.store.close)
        self.store.apply_schema()

    def seed(self, source_id, *rows):
        statements = [
            "INSERT INTO sources (source_id,provider,official_authority,"
            "jurisdiction,runner,rights_class,license,robots_status,"
            "registry_sha256,updated_at) VALUES (" + sql_value(source_id)
            + ",'p','a','j','r','c','l','s','h','t');"]
        for external_id, outcome in rows:
            statements.append(
                "INSERT INTO records (source_id,kind,external_id,title,"
                "official_url,fetched_at,content_sha256,rights_class,outcome)"
                " VALUES (" + sql_value(source_id) + ",'council_qa',"
                + sql_value(external_id)
                + ",'t','https://www.tncc.gov.tw/pdf/x','f','h','c',"
                + sql_value(outcome) + ");")
        self.store.execute_batch("\n".join(statements))

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        runner = qa_source(copy.deepcopy(TNN))["runner"]
        with patch.object(self.cli, "ADAPTERS", {"tnn_qa": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-COUNCIL-TNN-QA": "tnn_qa"}), \
                patch.object(self.cli, "SqliteStore",
                             lambda path: self.store), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-TNN-QA", "status": "OK",
                    "exit_code": 0, "warnings": []}), \
                patch.dict(self.cli.os.environ,
                           {"NATIONAL_RUNNER": runner}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor

    def test_daily_run_passes_stored_outcomes(self):
        self.seed("N-COUNCIL-TNN-QA",
                  ("tnn-qa:b:2:0", REAL_ANSWER),
                  ("tnn-qa:a:1:0", "臺南市議會第4屆第6次定期會議事錄 2744"))
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TNN-QA"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertEqual(
            constructor.call_args.kwargs["stored_outcomes"],
            [("tnn-qa:a:1:0", "臺南市議會第4屆第6次定期會議事錄 2744"),
             ("tnn-qa:b:2:0", REAL_ANSWER)])

    def test_dry_run_passes_no_stored_outcomes(self):
        self.seed("N-COUNCIL-TNN-QA", ("tnn-qa:a:1:0", "2744"))
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TNN-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertNotIn("stored_outcomes", constructor.call_args.kwargs)

    def test_backfill_passes_no_stored_outcomes(self):
        self.seed("N-COUNCIL-TNN-QA", ("tnn-qa:a:1:0", "2744"))
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TNN-QA", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertEqual(constructor.call_args.kwargs, {"backfill": True})


if __name__ == "__main__":
    unittest.main()
