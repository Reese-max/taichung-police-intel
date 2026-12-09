"""Tests for the derived N-COUNCIL-TNN-QA source in the daily national sync."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

from national.adapters.tnn_qa import LIST_URL, TnnQaAdapter

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = json.loads((ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))
TNN = next(s for s in REGISTRY["sources"] if s["national_source_id"] == "N-COUNCIL-TNN")


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_tnn_qa", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncTnnQaTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"tnn_qa": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS", {"N-COUNCIL-TNN-QA": "tnn_qa"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-TNN-QA", "status": "OK",
                    "exit_code": 0, "warnings": []}) as load_call, \
                patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": TNN["runner"]}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor, load_call

    def test_registered_in_sync_cli(self):
        self.assertEqual(self.cli.SOURCE_ADAPTERS["N-COUNCIL-TNN-QA"], "tnn_qa")
        self.assertIs(self.cli.ADAPTERS["tnn_qa"], TnnQaAdapter)
        self.assertEqual(self.cli.SOURCE_ADAPTERS["N-COUNCIL-TNN"], "tnn")

    def test_source_flag_selects_derived_source(self):
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TNN-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        source = constructor.call_args.args[0]
        self.assertEqual(source["national_source_id"], "N-COUNCIL-TNN-QA")
        self.assertEqual(source["endpoints"], [LIST_URL])
        self.assertEqual(constructor.call_args.kwargs, {"backfill": False})
        load_call.assert_called_once()

    def test_full_dry_run_includes_derived_source(self):
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        source = constructor.call_args.args[0]
        self.assertEqual(source["national_source_id"], "N-COUNCIL-TNN-QA")
        self.assertEqual(source["endpoints"], [LIST_URL])
        load_call.assert_called_once()


if __name__ == "__main__":
    unittest.main()
