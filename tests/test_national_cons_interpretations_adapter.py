"""Tests for the cons.judicial.gov.tw 大法官解釋 list adapter."""
import contextlib
import importlib.util
import io
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

import requests

import intel_v2.http_fetch
import national.loader
from national.adapters.cons_interpretations import (
    CONS_INTERPRETATION_SOURCE_ID, ConsInterpretationsAdapter,
    cons_interpretation_source,
)
from national.cons_interpretations import (
    INTERPRETATION_LIST_URL, interpretation_list_page_url,
    interpretation_record, list_interpretation_items,
)

ROOT = Path(__file__).resolve().parents[1]


def interpretation_block(iid, number, decided="2021-12-24"):
    return ('<ul class="tcont flex">'
            '<li><span>解釋公布日期</span><div class="cont"> {decided} </div></li>'
            '<li><span>解釋字號</span><div class="cont" title="x">'
            '<a target="_blank" href="/docdata.aspx?fid=100&amp;id={iid}">'
            ' 釋字第{number}號【某案{number}】 </a></div></li></ul>'
            ).format(iid=iid, number=number, decided=decided)


def list_page(blocks):
    return "<html><body>" + "".join(blocks) + "</body></html>"


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_cons_interpretations", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ConsInterpretationsAdapterTests(unittest.TestCase):
    def adapter(self, pages):
        """pages maps each requested URL to an HTML str or an exception."""
        source = cons_interpretation_source()
        adapter = ConsInterpretationsAdapter(source, session=Mock(headers={}))

        def respond(url, *, max_bytes, **kwargs):
            result = pages[url]
            if isinstance(result, Exception):
                raise result
            return Mock(content=result.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return adapter, mock_response, source

    def test_single_list_page_request(self):
        blocks = [
            interpretation_block(101, 1),
            interpretation_block(102, 2),
            interpretation_block(103, 3),
            interpretation_block(101, 1),
        ]
        adapter, mock_response, source = self.adapter(
            {INTERPRETATION_LIST_URL: list_page(blocks)})
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(
            [call.args[0] for call in mock_response.call_args_list],
            [INTERPRETATION_LIST_URL])
        self.assertEqual(len(records), 3)
        for record in records:
            self.assertEqual(record["kind"], "constitutional_interpretation")
            self.assertTrue(
                record["external_id"].startswith("cons-interpretation:"))

    def test_stops_when_next_page_has_no_new_ids(self):
        first = list_page(
            [interpretation_block(iid, iid) for iid in range(1, 21)])
        second = list_page(
            [interpretation_block(iid, iid) for iid in range(1, 21)])
        pages = {INTERPRETATION_LIST_URL: first,
                 interpretation_list_page_url(1): second}
        adapter, mock_response, source = self.adapter(pages)
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(
            [call.args[0] for call in mock_response.call_args_list],
            [INTERPRETATION_LIST_URL, interpretation_list_page_url(1)])
        self.assertEqual(len(records), 20)

    def test_empty_page_warns(self):
        adapter, _, source = self.adapter(
            {INTERPRETATION_LIST_URL: "<html><body><p>無資料</p></body></html>"})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertIn(
            "cons.judicial interpretation list page listed no interpretations",
            adapter.warnings)

    def test_later_page_request_failure_warns(self):
        first = list_page(
            [interpretation_block(iid, iid) for iid in range(1, 21)])
        pages = {INTERPRETATION_LIST_URL: first,
                 interpretation_list_page_url(1): requests.ConnectionError()}
        adapter, mock_response, source = self.adapter(pages)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 20)
        self.assertEqual(len(adapter.warnings), 1)
        self.assertTrue(adapter.warnings[0].startswith(
            "cons.judicial interpretation list page 2 could not be read"))

    def test_cursor_rejected(self):
        source = cons_interpretation_source()
        adapter = ConsInterpretationsAdapter(source, session=Mock(headers={}))
        with self.assertRaises(ValueError):
            adapter.fetch(source, "x")


class ConsInterpretationSourceTests(unittest.TestCase):
    def test_returns_fresh_dict_each_call(self):
        first = cons_interpretation_source()
        first["national_source_id"] = "MUTATED"
        first["endpoints"].append("https://evil.example")
        second = cons_interpretation_source()
        self.assertEqual(second["national_source_id"], "N-CONS-INTERP")
        self.assertEqual(second["endpoints"], [INTERPRETATION_LIST_URL])

    def test_source_scope_runner_and_robots(self):
        source = cons_interpretation_source()
        self.assertEqual(source["runner"], "xisx-pc")
        self.assertEqual(source["scope"]["refresh_days"], 7)
        self.assertIn(source["robots"]["status"],
                      intel_v2.http_fetch.RobotsPolicy.ALLOWED)
        self.assertGreaterEqual(
            source["min_request_interval_seconds"], 1)

    def test_record_normalizes(self):
        item = list_interpretation_items(
            list_page([interpretation_block(101, 1)]))[0]
        row = national.loader.normalize(
            cons_interpretation_source(), interpretation_record(item))
        self.assertEqual(row["source_id"], "N-CONS-INTERP")
        self.assertEqual(row["jurisdiction"], "全國")
        self.assertEqual(row["rights_class"], "METADATA_ONLY")
        self.assertEqual(row["event_date"], item["decided"])
        self.assertTrue(row["official_url"].startswith(
            "https://cons.judicial.gov.tw/"))


class NationalSyncConsInterpretationsTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def test_registered_in_sync_cli(self):
        self.assertEqual(
            self.cli.SOURCE_ADAPTERS["N-CONS-INTERP"], "cons_interp")
        self.assertIs(self.cli.ADAPTERS["cons_interp"],
                      ConsInterpretationsAdapter)

    def test_source_flag_selects_cons_interp(self):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS",
                          {"cons_interp": constructor}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-CONS-INTERP", "status": "OK",
                    "exit_code": 0, "warnings": []}) as load_call, \
                patch.dict(self.cli.os.environ,
                           {"NATIONAL_RUNNER": "xisx-pc"}), \
                patch.object(self.cli.sys, "argv",
                             ["national-sync", "--store", "sqlite::memory:",
                              "--source", "N-CONS-INTERP", "--dry-run"]), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertEqual(
            constructor.call_args.args[0]["national_source_id"],
            "N-CONS-INTERP")
        self.assertEqual(constructor.call_args.kwargs, {})
        load_call.assert_called_once()


if __name__ == "__main__":
    unittest.main()
