import contextlib
import importlib.util
import io
import json
import unittest
from unittest.mock import Mock, call, patch

from national.store import ROOT, SqliteStore, WranglerD1Store


def load_cli():
    spec = importlib.util.spec_from_file_location("national_sync_failures", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


# Non-council sources run first, in registry order.
SOURCE_IDS = ["N-LY-ID20-BILLS", "N-LY-ID6-INTERP", "N-PCC-WEB", "N-PCC-GPA", "N-ODP-CATALOG"]


class NationalSyncStoreFailureTests(unittest.TestCase):
    def setUp(self):
        self.store = SqliteStore(":memory:")
        self.store.apply_schema()
        self.addCleanup(self.store.close)
        self.cli = load_cli()

    def invoke(self, source_ids, *, fail_latest_for=(), load=None):
        adapters = []
        constructor = Mock(side_effect=lambda source, **kwargs: adapters.append(Mock()) or adapters[-1])

        def latest_run(source_id):
            if source_id in fail_latest_for:
                raise RuntimeError("D1 read failed for " + source_id)
            return None

        def default_load(store, source, adapter, **kwargs):
            return {"source_id": source["national_source_id"], "status": "OK",
                    "exit_code": 0, "warnings": []}

        output, errors = io.StringIO(), io.StringIO()
        with patch.object(self.cli, "ADAPTERS", {"txg": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS", {sid: "txg" for sid in source_ids}), \
                patch.object(self.cli, "SqliteStore", return_value=self.store), \
                patch.object(self.store, "close"), \
                patch.object(self.store, "latest_run", side_effect=latest_run) as latest_call, \
                patch.object(self.cli, "load", side_effect=load or default_load) as load_call, \
                patch("national.store.time.sleep"), \
                patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": "github-actions"}), \
                patch.object(self.cli.sys, "argv", ["national-sync", "--store", "sqlite::memory:"]), \
                contextlib.redirect_stdout(output), contextlib.redirect_stderr(errors):
            code = self.cli.main()
        return code, json.loads(output.getvalue()), load_call, latest_call, adapters

    def test_failed_read_skips_only_that_source(self):
        first, rest = SOURCE_IDS[0], SOURCE_IDS[1:3]
        code, report, load_call, _, _ = self.invoke([first, *rest], fail_latest_for={first})
        self.assertEqual(code, 1)
        run = report["runs"][0]
        self.assertEqual((run["source_id"], run["status"]), (first, "ERROR"))
        self.assertIn("D1 read failed for " + first, run["error"])
        self.assertIn("RuntimeError", run["error"])
        self.assertEqual([call.args[1]["national_source_id"] for call in load_call.call_args_list], rest)

    def test_failed_load_still_runs_next_source_and_closes_adapter(self):
        def load(store, source, adapter, **kwargs):
            if source["national_source_id"] == SOURCE_IDS[0]:
                raise RuntimeError("run receipt write failed")
            return {"source_id": source["national_source_id"], "status": "OK",
                    "exit_code": 0, "warnings": []}

        code, report, load_call, _, adapters = self.invoke(SOURCE_IDS[:2], load=load)
        self.assertEqual(code, 1)
        self.assertEqual(load_call.call_count, 2)
        self.assertEqual(load_call.call_args_list[1].args[1]["national_source_id"], SOURCE_IDS[1])
        adapters[0].close.assert_called_once()
        adapters[1].close.assert_called_once()
        self.assertEqual(report["runs"][0]["status"], "ERROR")

    def test_three_consecutive_failures_stop_the_loop(self):
        code, report, load_call, latest_call, _ = self.invoke(SOURCE_IDS, fail_latest_for=set(SOURCE_IDS))
        self.assertEqual(code, 1)
        self.assertEqual(latest_call.call_count, 3)
        load_call.assert_not_called()
        self.assertTrue(report["error"].startswith("stopped after 3 consecutive source failures"))
        self.assertEqual([run["status"] for run in report["runs"]], ["ERROR"] * 3)

    def test_a_successful_source_resets_the_failure_streak(self):
        failing = {SOURCE_IDS[0], SOURCE_IDS[1], SOURCE_IDS[3], SOURCE_IDS[4]}
        code, report, load_call, latest_call, _ = self.invoke(SOURCE_IDS, fail_latest_for=failing)
        self.assertEqual(code, 1)
        self.assertEqual(latest_call.call_count, 5)
        self.assertEqual([call.args[1]["national_source_id"] for call in load_call.call_args_list],
                         [SOURCE_IDS[2]])
        self.assertNotIn("stopped after 3 consecutive", report.get("error", ""))
        self.assertEqual(len(report["runs"]), 5)


class WranglerReadRetryTests(unittest.TestCase):
    def remote_store(self):
        with patch("national.store.shutil.which", return_value="wrangler"):
            return WranglerD1Store(remote=True)

    def failure(self, message="boom"):
        return Mock(returncode=1, stdout=message, stderr="")

    def success(self, stdout):
        return Mock(returncode=0, stdout=stdout, stderr="")

    def test_remote_query_retries_then_returns_rows(self):
        store = self.remote_store()
        rows = [{"external_id": "a"}]
        calls = [self.failure(), self.failure(),
                 self.success('[{"results": ' + json.dumps(rows) + ', "success": true, "meta": {}}]')]
        with patch("national.store.subprocess.run", side_effect=calls) as run, \
                patch("national.store.time.sleep") as sleep:
            self.assertEqual(store.query("SELECT 1"), rows)
        self.assertEqual(run.call_count, 3)
        self.assertEqual(sleep.call_args_list, [call(2), call(5)])

    def test_remote_query_reraises_after_three_failures(self):
        store = self.remote_store()
        with patch("national.store.subprocess.run",
                   return_value=self.failure("daily limit exceeded")) as run, \
                patch("national.store.time.sleep") as sleep, \
                self.assertRaises(RuntimeError) as caught:
            store.query("SELECT 1")
        self.assertEqual(run.call_count, 3)
        self.assertEqual(sleep.call_args_list, [call(2), call(5)])
        self.assertIn("daily limit exceeded", str(caught.exception))

    def test_remote_execute_batch_never_retries(self):
        store = self.remote_store()
        with patch("national.store.subprocess.run", return_value=self.failure()) as run, \
                patch("national.store.time.sleep") as sleep, \
                self.assertRaises(RuntimeError):
            store.execute_batch("SELECT 1;")
        self.assertEqual(run.call_count, 1)
        sleep.assert_not_called()

    def test_local_query_never_retries(self):
        with patch("national.store.shutil.which", return_value="wrangler"):
            store = WranglerD1Store(remote=False)
        with patch("national.store.subprocess.run", return_value=self.failure()) as run, \
                patch("national.store.time.sleep") as sleep, \
                self.assertRaises(RuntimeError):
            store.query("SELECT 1")
        self.assertEqual(run.call_count, 1)
        sleep.assert_not_called()

    def test_remote_database_size_retries_like_query(self):
        store = self.remote_store()
        calls = [self.failure(), self.failure(), self.success('{"file_size": 123}')]
        with patch("national.store.subprocess.run", side_effect=calls) as run, \
                patch("national.store.time.sleep") as sleep:
            self.assertEqual(store.database_size_bytes(), 123)
        self.assertEqual(run.call_count, 3)
        self.assertEqual(sleep.call_args_list, [call(2), call(5)])


if __name__ == "__main__":
    unittest.main()
