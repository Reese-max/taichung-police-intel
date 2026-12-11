"""Tests for the code-defined N-NPA-FRAUD source in the daily national sync."""
import contextlib
import importlib.util
import io
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

import intel_v2.http_fetch
import national.loader
from national.adapters.npa_fraud import NpaFraudAdapter, fraud_source
from national.npa_fraud import FRAUD_CSV_URL, FRAUD_DATASET_URL, fraud_record

ROOT = Path(__file__).resolve().parents[1]

CSV_HEADER = "年度,月,查緝不法犯罪集團團數,查緝不法犯罪集團人數,查扣不法所得金額,攔阻金額"
CSV_PAGE = CSV_HEADER + "\n113,9,5,12,1000,2000\n113,10,6,14,1500,2500\n"


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_npa_fraud", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncNpaFraudTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()
        self.source = fraud_source()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"npa_fraud": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS", {"N-NPA-FRAUD": "npa_fraud"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-NPA-FRAUD", "status": "OK",
                    "exit_code": 0, "warnings": []}) as load_call, \
                patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": "github-actions"}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor, load_call

    def fetch_csv(self, body):
        adapter = NpaFraudAdapter(self.source, session=Mock(headers={}))
        response = Mock()
        response.content = body
        with patch.object(adapter, "response", return_value=response) as request:
            records, cursor = adapter.fetch(self.source, None)
        return adapter, request, response, records, cursor

    def test_fraud_source_row(self):
        source = fraud_source()
        self.assertEqual(source["national_source_id"], "N-NPA-FRAUD")
        self.assertEqual(source["runner"], "github-actions")
        self.assertEqual(source["rights_class"], "METADATA_ONLY")
        self.assertEqual(source["allowed_hosts"], ["https://opdadm.moi.gov.tw"])
        self.assertEqual(source["endpoints"], [FRAUD_CSV_URL])
        self.assertIn(source["robots"]["status"], intel_v2.http_fetch.RobotsPolicy.ALLOWED)
        self.assertGreaterEqual(source["min_request_interval_seconds"], 1)
        self.assertEqual(source["scope"]["refresh_days"], 1)
        mutated = fraud_source()
        mutated["allowed_hosts"].append("x")
        self.assertEqual(fraud_source()["allowed_hosts"], ["https://opdadm.moi.gov.tw"])

    def test_record_normalizes(self):
        record = fraud_record(
            {"roc_year": 113, "month": 9, "groups": 5, "people": 12,
             "seized_amount": 1000, "prevented_amount": 2000})
        row = national.loader.normalize(fraud_source(), record)
        self.assertEqual(row["source_id"], "N-NPA-FRAUD")
        self.assertEqual(row["kind"], "fraud_statistic")
        self.assertEqual(row["jurisdiction"], "內政部警政署")
        self.assertEqual(row["authority"], "內政部警政署")
        self.assertEqual(row["official_url"], FRAUD_DATASET_URL)
        self.assertIsNone(row["event_date"])
        self.assertEqual(row["rights_class"], "METADATA_ONLY")

    def test_fetch_parses_csv(self):
        adapter, request, response, records, cursor = self.fetch_csv(
            CSV_PAGE.encode("utf-8-sig"))
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 2)
        self.assertEqual([record["kind"] for record in records],
                         ["fraud_statistic", "fraud_statistic"])
        self.assertEqual(records[0]["external_id"], "npa-fraud:113-09")
        self.assertEqual(records[1]["external_id"], "npa-fraud:113-10")
        self.assertEqual(records[0]["official_url"], FRAUD_DATASET_URL)
        request.assert_called_once()
        self.assertEqual(request.call_args.args[0], FRAUD_CSV_URL)
        response.close.assert_called_once()

    def test_fetch_header_only_warns(self):
        adapter, _request, _response, records, cursor = self.fetch_csv(
            (CSV_HEADER + "\n").encode("utf-8-sig"))
        self.assertEqual(records, [])
        self.assertIsNone(cursor)
        self.assertEqual(adapter.warnings,
                         ["NPA fraud CSV listed no monthly rows"])

    def test_fetch_bad_header_raises(self):
        adapter = NpaFraudAdapter(self.source, session=Mock(headers={}))
        response = Mock()
        response.content = "a,b,c\n1,2,3\n".encode("utf-8")
        with patch.object(adapter, "response", return_value=response):
            with self.assertRaises(ValueError):
                adapter.fetch(self.source, None)
        response.close.assert_called_once()

    def test_fetch_rejects_cursor(self):
        adapter = NpaFraudAdapter(self.source, session=Mock(headers={}))
        with self.assertRaises(ValueError):
            adapter.fetch(self.source, "x")

    def test_registered_in_sync_cli(self):
        self.assertEqual(self.cli.SOURCE_ADAPTERS["N-NPA-FRAUD"], "npa_fraud")
        self.assertIs(self.cli.ADAPTERS["npa_fraud"], NpaFraudAdapter)

    def test_source_flag_selects_npa_fraud(self):
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-NPA-FRAUD", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertEqual(constructor.call_args.args[0]["national_source_id"], "N-NPA-FRAUD")
        self.assertEqual(constructor.call_args.kwargs, {})
        load_call.assert_called_once()


if __name__ == "__main__":
    unittest.main()
