"""Tests for the code-defined N-NPA-LAW-ORDER source in the daily national sync."""
import contextlib
import importlib.util
import io
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

import intel_v2.http_fetch
import national.loader
import national.npa_law_orders
from national.adapters.npa_law_orders import NpaLawOrdersAdapter, law_order_source

ROOT = Path(__file__).resolve().parents[1]

# A serno the list-page parser accepts (same shape as
# tests/test_national_npa_law_orders.py).
SERNO = "fad4f09d-a5b9-48f5-b0d7-8a649747fddf"


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_npa_law_orders", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncNpaLawOrdersTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()
        self.source = law_order_source()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"npa_law_order": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-NPA-LAW-ORDER": "npa_law_order"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-NPA-LAW-ORDER", "status": "OK",
                    "exit_code": 0, "warnings": []}) as load_call, \
                patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": "github-actions"}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor, load_call

    def test_registered_in_sync_cli(self):
        self.assertEqual(self.cli.SOURCE_ADAPTERS["N-NPA-LAW-ORDER"], "npa_law_order")
        self.assertIs(self.cli.ADAPTERS["npa_law_order"], NpaLawOrdersAdapter)

    def test_source_flag_selects_npa_law_order(self):
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-NPA-LAW-ORDER", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertEqual(constructor.call_args.args[0]["national_source_id"],
                         "N-NPA-LAW-ORDER")
        self.assertEqual(constructor.call_args.kwargs, {})
        load_call.assert_called_once()

    def test_unpatched_source_flag_is_known(self):
        adapters = dict(self.cli.ADAPTERS)
        adapters["npa_law_order"] = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", adapters), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-NPA-LAW-ORDER", "status": "OK",
                    "exit_code": 0, "warnings": []}), \
                patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": "github-actions"}), \
                patch.object(self.cli.sys, "argv",
                             ["national-sync", "--source", "N-NPA-LAW-ORDER",
                              "--dry-run", "--store", "sqlite::memory:"]), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        self.assertEqual(code, 0)

    def test_record_normalizes(self):
        record = national.npa_law_orders.law_order_record({
            "serno": "abc",
            "title": "警察職權行使法施行細則修正",
            "published": "2026-12-01",
            "url": national.npa_law_orders.law_order_url(SERNO),
        })
        row = national.loader.normalize(law_order_source(), record)
        self.assertEqual(row["source_id"], "N-NPA-LAW-ORDER")
        self.assertEqual(row["kind"], "police_law_order")
        self.assertEqual(row["jurisdiction"], "內政部警政署")
        self.assertEqual(row["rights_class"], "METADATA_ONLY")
        self.assertEqual(row["event_date"], "2026-12-01")
        self.assertTrue(row["official_url"].startswith("https://www.npa.gov.tw/"))

    def test_source_runner_and_robots(self):
        self.assertEqual(law_order_source()["runner"], "github-actions")
        self.assertIn(law_order_source()["robots"]["status"],
                      intel_v2.http_fetch.RobotsPolicy.ALLOWED)
        self.assertGreaterEqual(
            law_order_source()["min_request_interval_seconds"], 1)


if __name__ == "__main__":
    unittest.main()
