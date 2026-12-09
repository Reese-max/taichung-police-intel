"""N-COUNCIL-NWT-QA refreshes daily so the PDF rotation window advances every sync."""
import contextlib
import copy
import importlib.util
import io
import json
from datetime import datetime, timedelta, timezone
import unittest
from unittest.mock import Mock, patch
from uuid import uuid4

from national.adapters.ntp_qa import qa_source
from national.store import ROOT, SqliteStore


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_ntp_qa_daily_refresh", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NtpQaDailyRefreshTests(unittest.TestCase):
    def setUp(self):
        self.store = SqliteStore(":memory:")
        self.store.apply_schema()
        self.addCleanup(self.store.close)
        self.cli = load_cli()
        self.registry = json.loads(
            (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))
        self.sources = {source["national_source_id"]: source
                        for source in self.registry["sources"]}
        self.nwt_row = self.sources["N-COUNCIL-NWT"]

    def record_run(self, source_id, *, status="OK", days_ago=0, cursor_after=None):
        finished = datetime.now(timezone.utc) - timedelta(days=days_ago)
        self.store.execute_batch(
            "INSERT INTO runs (run_id,source_id,started_at,finished_at,status,fetched,changed,rows_written,"
            "cursor_before,cursor_after,error) VALUES ('" + str(uuid4()) + "',"
            "'" + source_id + "','" + finished.isoformat() + "','" + finished.isoformat() + "','" + status
            + "',0,0,0,NULL," + ("NULL" if cursor_after is None else "'{}'") + ",NULL);"
        )

    def invoke(self):
        constructor = Mock(return_value=Mock())
        output = io.StringIO()
        errors = io.StringIO()
        with patch.object(self.cli, "ADAPTERS", {"ntp_qa": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS", {"N-COUNCIL-NWT-QA": "ntp_qa"}), \
                patch.object(self.cli, "SqliteStore", return_value=self.store), \
                patch.object(self.store, "close"), \
                patch.object(self.cli, "load", return_value={
                    "status": "OK", "exit_code": 0, "warnings": []}), \
                patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": self.nwt_row["runner"]}), \
                patch.object(self.cli.sys, "argv", ["national-sync", "--store", "sqlite::memory:",
                                                    "--source", "N-COUNCIL-NWT-QA"]), \
                contextlib.redirect_stdout(output), contextlib.redirect_stderr(errors):
            code = self.cli.main()
        return code, json.loads(output.getvalue()), constructor

    def test_qa_source_refreshes_daily(self):
        source = qa_source(copy.deepcopy(self.nwt_row))
        self.assertEqual(source["scope"],
                         {"jurisdiction": "新北市", "refresh_days": 1})

    def test_run_one_day_after_ok_run_is_not_fresh(self):
        self.record_run("N-COUNCIL-NWT-QA", days_ago=1)
        code, report, constructor = self.invoke()
        self.assertEqual(code, 0)
        run = report["runs"][0]
        self.assertNotEqual(run.get("reason"), "FRESH")
        constructor.assert_called_once()

    def test_run_same_day_after_ok_run_is_still_fresh(self):
        self.record_run("N-COUNCIL-NWT-QA", days_ago=0)
        code, report, constructor = self.invoke()
        self.assertEqual(code, 0)
        run = report["runs"][0]
        self.assertEqual(run.get("reason"), "FRESH")
        constructor.assert_not_called()


if __name__ == "__main__":
    unittest.main()
