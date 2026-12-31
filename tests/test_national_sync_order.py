import contextlib
import importlib.util
import io
import json
import unittest
from unittest.mock import Mock, patch

from national.store import ROOT, SqliteStore


class NationalSyncOrderTests(unittest.TestCase):
    def test_police_qa_sources_run_before_council_bill_lists(self):
        spec = importlib.util.spec_from_file_location("national_sync", ROOT / "scripts/national-sync.py")
        cli = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cli)
        constructors = {name: Mock() for name in ("txg", "tnn", "txg_qa", "tnn_qa", "npa_news")}

        def open_store(path):
            store = SqliteStore(path)
            store.apply_schema()
            return store

        output = io.StringIO()
        with patch.object(cli, "ADAPTERS", constructors), patch.object(cli, "SOURCE_ADAPTERS", {
                "N-COUNCIL-TXG": "txg", "N-COUNCIL-TNN": "tnn",
                "N-COUNCIL-TXG-QA": "txg_qa", "N-COUNCIL-TNN-QA": "tnn_qa",
                "N-NPA-NEWS": "npa_news"}), \
                patch.object(cli, "SqliteStore", side_effect=open_store), \
                patch.object(cli, "check_guards", return_value={"remaining_rows": 90_000}), \
                patch.dict(cli.os.environ, {"NATIONAL_RUNNER": "github-actions"}), \
                patch.object(cli.sys, "argv", ["national-sync", "--store", "sqlite::memory:",
                                               "--stop-after-minutes", "0"]), \
                contextlib.redirect_stdout(output), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(cli.main(), 0)

        runs = json.loads(output.getvalue())["runs"]
        ids = [run["source_id"] for run in runs]
        self.assertEqual(sorted(ids), sorted(
            ["N-COUNCIL-TXG", "N-COUNCIL-TNN", "N-COUNCIL-TXG-QA",
             "N-COUNCIL-TNN-QA", "N-NPA-NEWS"]))
        self.assertTrue(all(run["status"] == "SKIPPED" for run in runs))
        for constructor in constructors.values():
            constructor.assert_not_called()

        council = [ids.index(source_id) for source_id in ids if source_id.startswith("N-COUNCIL-")]
        self.assertLess(ids.index("N-NPA-NEWS"), min(council))
        for qa in ("N-COUNCIL-TXG-QA", "N-COUNCIL-TNN-QA"):
            for bills in ("N-COUNCIL-TXG", "N-COUNCIL-TNN"):
                self.assertLess(ids.index(qa), ids.index(bills))


if __name__ == "__main__":
    unittest.main()
