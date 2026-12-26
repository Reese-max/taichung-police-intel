"""Tests for the cons.judicial.gov.tw 憲法法庭判決 list adapter."""
import contextlib
import importlib.util
import io
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

import intel_v2.http_fetch
import national.loader
from national.adapters.cons_judgments import (
    CONS_JUDGMENT_SOURCE_ID, ConsJudgmentsAdapter, cons_judgment_source,
)
from national.cons_judgments import (
    JUDGMENT_LIST_URL, judgment_record, list_judgment_items,
)

ROOT = Path(__file__).resolve().parents[1]


def judgment_row(jid, case_number, decided="2026-12-11", title="某案"):
    return ('<ul class="tcont flex">'
            '<li><span>判決日期</span><div class="cont"> {decided} </div></li>'
            '<li><span>判決字號</span><div class="cont" title="x">'
            '<a target="_blank" href="/docdata.aspx?fid=38&amp;id={jid}">'
            '{case}【{title}】</a></div></li></ul>'
            ).format(jid=jid, case=case_number, decided=decided,
                     title=title)


def list_page(rows):
    return "<html><body>" + "".join(rows) + "</body></html>"


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_cons_judgments", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ConsJudgmentsAdapterTests(unittest.TestCase):
    def adapter(self, page_html):
        source = cons_judgment_source()
        adapter = ConsJudgmentsAdapter(source, session=Mock(headers={}))

        def respond(url, *, max_bytes, **kwargs):
            return Mock(content=page_html.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return adapter, mock_response, source

    def test_single_list_page_request(self):
        rows = [
            judgment_row(101, "115年憲判字第1號", title="某案一"),
            judgment_row(102, "115年憲判字第2號", title="某案二"),
            judgment_row(103, "115年憲判字第3號", title="某案三"),
            judgment_row(101, "115年憲判字第1號", title="某案一"),
        ]
        adapter, mock_response, source = self.adapter(list_page(rows))
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(
            [call.args[0] for call in mock_response.call_args_list],
            [JUDGMENT_LIST_URL])
        self.assertEqual(len(records), 3)
        for record in records:
            self.assertEqual(record["kind"], "constitutional_judgment")
            self.assertTrue(
                record["external_id"].startswith("cons-judgment:"))

    def test_empty_page_warns(self):
        adapter, _, source = self.adapter(
            "<html><body><p>無資料</p></body></html>")
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertIn(
            "cons.judicial judgment list page listed no judgments",
            adapter.warnings)

    def test_cursor_rejected(self):
        source = cons_judgment_source()
        adapter = ConsJudgmentsAdapter(source, session=Mock(headers={}))
        with self.assertRaises(ValueError):
            adapter.fetch(source, "x")


class ConsJudgmentSourceTests(unittest.TestCase):
    def test_returns_fresh_dict_each_call(self):
        first = cons_judgment_source()
        first["national_source_id"] = "MUTATED"
        first["endpoints"].append("https://evil.example")
        second = cons_judgment_source()
        self.assertEqual(second["national_source_id"], "N-CONS-JUDGMENT")
        self.assertEqual(second["endpoints"], [JUDGMENT_LIST_URL])

    def test_source_runner_and_robots(self):
        source = cons_judgment_source()
        self.assertEqual(source["runner"], "xisx-pc")
        self.assertIn(source["robots"]["status"],
                      intel_v2.http_fetch.RobotsPolicy.ALLOWED)
        self.assertGreaterEqual(
            source["min_request_interval_seconds"], 1)

    def test_record_normalizes(self):
        item = list_judgment_items(
            list_page([judgment_row(101, "115年憲判字第1號")]))[0]
        row = national.loader.normalize(
            cons_judgment_source(), judgment_record(item))
        self.assertEqual(row["source_id"], "N-CONS-JUDGMENT")
        self.assertEqual(row["jurisdiction"], "全國")
        self.assertEqual(row["rights_class"], "METADATA_ONLY")
        self.assertEqual(row["event_date"], item["decided"])
        self.assertTrue(row["official_url"].startswith(
            "https://cons.judicial.gov.tw/"))


class NationalSyncConsJudgmentsTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def test_registered_in_sync_cli(self):
        self.assertEqual(
            self.cli.SOURCE_ADAPTERS["N-CONS-JUDGMENT"], "cons_judgment")
        self.assertIs(self.cli.ADAPTERS["cons_judgment"],
                      ConsJudgmentsAdapter)

    def test_source_flag_selects_cons_judgment(self):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS",
                          {"cons_judgment": constructor}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-CONS-JUDGMENT", "status": "OK",
                    "exit_code": 0, "warnings": []}) as load_call, \
                patch.dict(self.cli.os.environ,
                           {"NATIONAL_RUNNER": "xisx-pc"}), \
                patch.object(self.cli.sys, "argv",
                             ["national-sync", "--store", "sqlite::memory:",
                              "--source", "N-CONS-JUDGMENT", "--dry-run"]), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertEqual(
            constructor.call_args.args[0]["national_source_id"],
            "N-CONS-JUDGMENT")
        self.assertEqual(constructor.call_args.kwargs, {})
        load_call.assert_called_once()


if __name__ == "__main__":
    unittest.main()
