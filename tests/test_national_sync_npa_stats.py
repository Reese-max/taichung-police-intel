"""Tests for the code-defined N-NPA-STATS source in the daily national sync."""
import contextlib
from datetime import date
import importlib.util
import io
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

import intel_v2.http_fetch
import national.loader
from national.adapters.npa_stats import NpaStatsAdapter, stats_source
from national.npa_stats import BULLETIN_LIST_URL, bulletin_record

ROOT = Path(__file__).resolve().parents[1]


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_npa_stats", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncNpaStatsTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"npa_stats": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS", {"N-NPA-STATS": "npa_stats"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-NPA-STATS", "status": "OK",
                    "exit_code": 0, "warnings": []}) as load_call, \
                patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": "github-actions"}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor, load_call

    def test_stats_source_row(self):
        source = stats_source()
        self.assertEqual(source["national_source_id"], "N-NPA-STATS")
        self.assertEqual(source["runner"], "github-actions")
        self.assertEqual(source["rights_class"], "METADATA_ONLY")
        self.assertEqual(source["allowed_hosts"], ["https://www.npa.gov.tw"])
        self.assertEqual(source["endpoints"], [BULLETIN_LIST_URL])
        self.assertIn(source["robots"]["status"], intel_v2.http_fetch.RobotsPolicy.ALLOWED)
        self.assertGreaterEqual(source["min_request_interval_seconds"], 1)
        self.assertEqual(source["scope"]["refresh_days"], 1)
        mutated = stats_source()
        mutated["allowed_hosts"].append("x")
        self.assertEqual(stats_source()["allowed_hosts"], ["https://www.npa.gov.tw"])

    def test_record_normalizes(self):
        record = bulletin_record(
            {"roc_year": 115, "week": 50, "published": "2026-12-09",
             "excerpt": "失蹤人口統計"},
            "https://www.npa.gov.tw/ch/app/data/doc?module=wg057&detailNo=101&type=s")
        row = national.loader.normalize(stats_source(), record)
        self.assertEqual(row["source_id"], "N-NPA-STATS")
        self.assertEqual(row["kind"], "stats_bulletin")
        self.assertEqual(row["jurisdiction"], "內政部警政署")
        self.assertEqual(row["authority"], "內政部警政署")
        self.assertEqual(row["event_date"], "2026-12-09")
        self.assertEqual(row["rights_class"], "METADATA_ONLY")

    def test_adapter_accepts_source(self):
        NpaStatsAdapter(stats_source(), session=Mock(headers={}))

    def test_registered_in_sync_cli(self):
        self.assertEqual(self.cli.SOURCE_ADAPTERS["N-NPA-STATS"], "npa_stats")
        self.assertIs(self.cli.ADAPTERS["npa_stats"], NpaStatsAdapter)

    def test_source_flag_selects_npa_stats(self):
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-NPA-STATS", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertEqual(constructor.call_args.args[0]["national_source_id"], "N-NPA-STATS")
        self.assertEqual(set(constructor.call_args.kwargs), {"today"})
        self.assertIs(type(constructor.call_args.kwargs["today"]), date)
        load_call.assert_called_once()

    def test_full_dry_run_includes_npa_stats(self):
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertEqual(constructor.call_args.args[0]["national_source_id"], "N-NPA-STATS")


if __name__ == "__main__":
    unittest.main()
