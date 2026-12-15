"""Tests for the code-defined N-NPA-LAW-DRAFT source in the daily national sync."""
import contextlib
import importlib.util
import io
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

import intel_v2.http_fetch
import national.loader
import national.npa_law_drafts
from national.adapters.npa_law_drafts import NpaLawDraftsAdapter, law_draft_source

ROOT = Path(__file__).resolve().parents[1]

# A serno the list-page parser accepts (same shape as
# tests/test_national_npa_law_drafts.py).
SERNO = "fad4f09d-a5b9-48f5-b0d7-8a649747fddf"


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_npa_law_drafts", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncNpaLawDraftsTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()
        self.source = law_draft_source()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"npa_law_draft": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-NPA-LAW-DRAFT": "npa_law_draft"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-NPA-LAW-DRAFT", "status": "OK",
                    "exit_code": 0, "warnings": []}) as load_call, \
                patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": "github-actions"}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor, load_call

    def test_registered_in_sync_cli(self):
        self.assertEqual(self.cli.SOURCE_ADAPTERS["N-NPA-LAW-DRAFT"], "npa_law_draft")
        self.assertIs(self.cli.ADAPTERS["npa_law_draft"], NpaLawDraftsAdapter)

    def test_source_flag_selects_npa_law_draft(self):
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-NPA-LAW-DRAFT", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertEqual(constructor.call_args.args[0]["national_source_id"],
                         "N-NPA-LAW-DRAFT")
        self.assertEqual(constructor.call_args.kwargs, {})
        load_call.assert_called_once()

    def test_unpatched_source_flag_is_known(self):
        adapters = dict(self.cli.ADAPTERS)
        adapters["npa_law_draft"] = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", adapters), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-NPA-LAW-DRAFT", "status": "OK",
                    "exit_code": 0, "warnings": []}), \
                patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": "github-actions"}), \
                patch.object(self.cli.sys, "argv",
                             ["national-sync", "--source", "N-NPA-LAW-DRAFT",
                              "--dry-run", "--store", "sqlite::memory:"]), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        self.assertEqual(code, 0)

    def test_record_normalizes(self):
        record = national.npa_law_drafts.law_draft_record({
            "serno": "abc",
            "title": "槍砲彈藥刀械管制條例施行細則修正草案",
            "published": "2026-12-01",
            "url": national.npa_law_drafts.law_draft_url(SERNO),
        })
        row = national.loader.normalize(law_draft_source(), record)
        self.assertEqual(row["source_id"], "N-NPA-LAW-DRAFT")
        self.assertEqual(row["kind"], "police_law_draft")
        self.assertEqual(row["jurisdiction"], "內政部警政署")
        self.assertEqual(row["rights_class"], "METADATA_ONLY")
        self.assertEqual(row["event_date"], "2026-12-01")
        self.assertTrue(row["official_url"].startswith("https://www.npa.gov.tw/"))

    def test_source_runner_and_robots(self):
        self.assertEqual(law_draft_source()["runner"], "github-actions")
        self.assertIn(law_draft_source()["robots"]["status"],
                      intel_v2.http_fetch.RobotsPolicy.ALLOWED)
        self.assertGreaterEqual(
            law_draft_source()["min_request_interval_seconds"], 1)


if __name__ == "__main__":
    unittest.main()
