"""Tests that the daily national sync passes today's UTC date to the N-NPA-STATS adapter."""
import contextlib
from datetime import date, datetime, timezone
import importlib.util
import io
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_npa_stats_today", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncNpaStatsTodayTests(unittest.TestCase):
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

    def test_daily_sync_passes_utc_today(self):
        before = datetime.now(timezone.utc).date()
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-NPA-STATS", "--dry-run"])
        after = datetime.now(timezone.utc).date()
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        kwargs = constructor.call_args.kwargs
        self.assertEqual(set(kwargs), {"today"})
        self.assertIs(type(kwargs["today"]), date)
        self.assertLessEqual(before, kwargs["today"])
        self.assertLessEqual(kwargs["today"], after)

    def test_backfill_flag_still_passes_today(self):
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-NPA-STATS", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(type(constructor.call_args.kwargs["today"]), date)

    def test_full_dry_run_passes_today(self):
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(type(constructor.call_args.kwargs["today"]), date)


if __name__ == "__main__":
    unittest.main()
