"""End-to-end registration check: the daily sync runs the TXG QA adapter source."""
import contextlib
import importlib.util
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.parse import urlsplit

from intel_v2 import http_fetch
from national.adapters.txg_qa import TxgQaAdapter
from national.store import ROOT, SqliteStore
from tests.test_http_fetch import response

REGISTRY = json.loads((ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))

MEETING = "11111111-1111-1111-1111-111111111111"

LIST_PAYLOAD = {"success": True, "data": {"pageNumber": 1, "pageSize": 1000,
                                          "totalCount": 1, "totalPages": 1,
                                          "data": [{"proceedingsId": MEETING,
                                                    "date": "2026-12-01T00:00:00"}]}}

DETAIL_PAYLOAD = {"success": True, "data": {
    "proceedingsId": MEETING,
    "meetingTypeName": "業務質詢",
    "sessionDisplay": "第4屆第9次定期會",
    "proceedingContents": [
        {"speaker": {"name": "王議員明哲"}, "content": "監視器何時補齊？", "isDeleted": False},
        {"speaker": {"name": "警察局局長"}, "content": "年底前完成。", "isDeleted": False},
    ],
}}


def load_cli():
    spec = importlib.util.spec_from_file_location("national_sync_txg_qa", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncTxgQaTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def test_registry_has_single_txg_qa_source_with_public_fields(self):
        matches = [s for s in REGISTRY["sources"]
                   if s["national_source_id"] == "N-COUNCIL-TXG-QA"]
        self.assertEqual(len(matches), 1)
        source = matches[0]
        self.assertEqual(source["runner"], "github-actions")
        self.assertEqual(source["scope"]["kind"], "council_qa")
        self.assertEqual(source["scope"]["jurisdiction"], "臺中市")
        self.assertEqual(set(source["public_fields"]),
                         {"title", "case_number", "event_date", "jurisdiction", "authority",
                          "official_url", "provider_url", "license", "proposer", "outcome"})

    def test_sync_registers_txg_qa_adapter(self):
        self.assertEqual(self.cli.SOURCE_ADAPTERS["N-COUNCIL-TXG-QA"], "txg_qa")
        self.assertIs(self.cli.ADAPTERS["txg_qa"], TxgQaAdapter)

    def test_main_syncs_one_council_qa_record(self):
        session = Mock(headers={})

        def get(url, **kwargs):
            path = urlsplit(url).path
            if path == "/robots.txt":
                return response(url=url, body=b"")
            if path.endswith("/FrontList"):
                return response(url=url, body=json.dumps(LIST_PAYLOAD).encode("utf-8"))
            if path.endswith("/FrontDetail"):
                return response(url=url, body=json.dumps(DETAIL_PAYLOAD).encode("utf-8"))
            raise AssertionError("unexpected URL " + url)

        session.get.side_effect = get
        with tempfile.TemporaryDirectory() as directory:
            db = Path(directory) / "national.sqlite"
            store = SqliteStore(str(db))
            store.apply_schema()
            output, errors = io.StringIO(), io.StringIO()
            with patch("requests.Session", return_value=session), \
                    patch.object(http_fetch.time, "sleep"), \
                    patch.object(self.cli, "SqliteStore", return_value=store), \
                    patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": "github-actions"}), \
                    patch.object(self.cli.sys, "argv",
                                 ["national-sync", "--store", "sqlite:" + str(db),
                                  "--source", "N-COUNCIL-TXG-QA"]), \
                    contextlib.redirect_stdout(output), contextlib.redirect_stderr(errors):
                code = self.cli.main()
            self.assertEqual(code, 0, errors.getvalue() + output.getvalue())
            report = json.loads(output.getvalue())
            self.assertEqual(report["runs"][0]["status"], "OK", report)
            check = SqliteStore(str(db))
            try:
                rows = check.query("SELECT * FROM records WHERE kind = 'council_qa'")
            finally:
                check.close()
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual(row["source_id"], "N-COUNCIL-TXG-QA")
        self.assertEqual(row["event_date"], "2026-12-01")
        self.assertEqual(row["proposer"], "王明哲")
        self.assertLessEqual(len(row["outcome"]), 120)
        self.assertTrue(row["outcome"])
        self.assertTrue(row["official_url"].startswith("https://yishi.tccc.gov.tw/"), row)


if __name__ == "__main__":
    unittest.main()
