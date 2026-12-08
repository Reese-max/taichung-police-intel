"""Tests for the derived N-COUNCIL-TXG-QA source in the daily national sync."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

from national.adapters.txg_qa import QA_ENDPOINT, TxgQaAdapter, qa_source
from national.loader import normalize
from national.txg_qa import exchange_records

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = json.loads((ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))
TXG = next(s for s in REGISTRY["sources"] if s["national_source_id"] == "N-COUNCIL-TXG")

MEETING = {
    "proceedings_id": "0f8e6b1c-2d3a-4b5c-9d7e-1a2b3c4d5e6f",
    "date": "2026-05-20",
    "session_display": "第4屆第7次定期會",
    "meeting_type": "業務質詢",
}
EXCHANGE = {
    "councilor": "王明哲",
    "question_ordinal": 3,
    "question_excerpt": "監視器何時補齊？",
    "answerer": "警察局吳局長敬田",
    "answer_ordinal": 4,
    "answer_excerpt": "年底前完成。",
}


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_txg_qa", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncTxgQaTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"txg_qa": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS", {"N-COUNCIL-TXG-QA": "txg_qa"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-TXG-QA", "status": "OK",
                    "exit_code": 0, "warnings": []}) as load_call, \
                patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": "github-actions"}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor, load_call

    def test_qa_source_derivation(self):
        derived = qa_source(TXG)
        self.assertEqual(derived["national_source_id"], "N-COUNCIL-TXG-QA")
        self.assertEqual(derived["endpoints"],
                         ["https://yishi.tccc.gov.tw/api/ProceedingsBackWeb/FrontList"])
        self.assertEqual(derived["scope"], {"jurisdiction": "臺中市", "refresh_days": 1})
        self.assertEqual(derived["runner"], "github-actions")
        self.assertEqual(derived["rights_class"], "METADATA_ONLY")
        self.assertEqual(TXG["national_source_id"], "N-COUNCIL-TXG")
        self.assertEqual(TXG["endpoints"],
                         ["https://yishi.tccc.gov.tw/api/Proposal/FrontList"])
        with self.assertRaises(ValueError):
            qa_source("abc")
        with self.assertRaises(ValueError):
            qa_source(dict(TXG, national_source_id="N-COUNCIL-KEE"))

    def test_registered_in_sync_cli(self):
        self.assertEqual(self.cli.SOURCE_ADAPTERS["N-COUNCIL-TXG-QA"], "txg_qa")
        self.assertIs(self.cli.ADAPTERS["txg_qa"], TxgQaAdapter)

    def test_record_normalizes_under_derived_source(self):
        record = exchange_records(MEETING, [EXCHANGE])[0]
        normalized = normalize(qa_source(TXG), record)
        self.assertEqual(normalized["source_id"], "N-COUNCIL-TXG-QA")
        self.assertEqual(normalized["kind"], "council_qa")
        self.assertEqual(normalized["jurisdiction"], "臺中市")

    def test_full_dry_run_sync_runs_derived_source(self):
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        source = constructor.call_args.args[0]
        self.assertEqual(source["national_source_id"], "N-COUNCIL-TXG-QA")
        self.assertEqual(source["endpoints"], [QA_ENDPOINT])
        load_call.assert_called_once()

    def test_source_flag_selects_derived_source(self):
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TXG-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        load_call.assert_called_once()


if __name__ == "__main__":
    unittest.main()
