"""Daily sync re-reads every stored Taipei QA record on a 7-day cycle."""
import contextlib
import copy
import importlib.util
import io
import json
import unittest
from collections import Counter
from datetime import date
from unittest.mock import Mock, patch

import requests

from national.adapters.tpe_dq_qa import TpeDqQaAdapter, qa_source
from national.loader import load
from national.store import ROOT, SqliteStore, sql_value
from national.tcc_dq import POLICE_LIST_URL

REGISTRY = json.loads((ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))
TPE = next(s for s in REGISTRY["sources"] if s["national_source_id"] == "N-COUNCIL-TPE")

EMPTY_PAGE = "<html></html>"
REPLY_PREFIX = "https://gaz.tcc.gov.tw/pdf/docReply.html?rid="

REPLY_OTHER_BUREAU = (
    '<section class="cp"><div id="htitle">臺北市政府 函 '
    '民國115年12月20日府授衛食藥1150159606號</div>'
    '<div class="cptable">說明：一、本府衛生局辦理抽驗。</div></section>')
REPLY_POLICE = (
    '<section class="cp"><div id="htitle">臺北市政府 函 '
    '民國115年12月21日府授警督字第1150000001號</div>'
    '<div class="cptable">主旨：有關警察勤務人力案，復如說明。</div></section>')
REPLY_NO_HTITLE = ('<section class="cp">'
                   '<div class="cptable">說明：一、本府都發局辦理。</div></section>')

LIST_PAGE = (
    '<ul><li><span class="num">1</span><span class="date">115-12-01</span>'
    '<span class="dept">警政衛生</span>'
    '<span class="dept">第14屆第6次定期大會</span>'
    '<a href="/pdf/index/doc_viewer.html?dataIndex=1&amp;fromPage=1" '
    'title="警察勤務人力"><span class="taghover">警察勤務人力</span></a>'
    '<div class="readset"><p>摘要一</p></div>'
    '<span class="starpage">王 閔生</span></li></ul>')
VIEWER_1_URL = ("https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html"
                "?dataIndex=1&fromPage=1")


def reply_url(rid):
    return REPLY_PREFIX + str(rid)


def viewer_html(rid):
    return "<a href=\"javascript:doReply('" + str(rid) + "')\">市府答覆文</a>"


def requested_rids(urls):
    return sorted(int(url[len(REPLY_PREFIX):]) for url in urls
                  if url.startswith(REPLY_PREFIX))


def qa_record(rid):
    return {"kind": "council_qa",
            "external_id": "tpe-dq-qa:" + str(rid),
            "title": "某議員問警察局：案" + str(rid),
            "case_number": "書面質詢 第14屆第6次定期大會",
            "event_date": "2026-12-01",
            "proposer": "某議員",
            "authority": "臺北市政府警察局",
            "outcome": "主旨：說明。",
            "official_url": reply_url(rid)}


class SeedAdapter:
    def __init__(self, records):
        self.records = records
        self.warnings = []

    def fetch(self, source, cursor):
        return self.records, None


class StoredRereadTests(unittest.TestCase):
    def make_adapter(self, today=None, stored_ids=None, bodies=None,
                     backfill=False):
        source = qa_source(copy.deepcopy(TPE))
        adapter = TpeDqQaAdapter(
            source, session=Mock(headers={}), backfill=backfill,
            today=today, stored_ids=stored_ids)
        urls = []
        mapping = {} if bodies is None else bodies

        def respond(url, **kw):
            urls.append(url)
            body = mapping.get(url, EMPTY_PAGE)
            if isinstance(body, Exception):
                raise body
            return Mock(content=body.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, urls

    def test_every_stored_record_reread_within_seven_days(self):
        stored = ["tpe-dq-qa:" + str(7 * k) for k in range(1, 401)]
        stored += ["tpe-dq-qa:" + str((i // 6) * 7 + i % 6 + 1)
                   for i in range(800)]
        self.assertEqual((len(stored), len(set(stored))), (1200, 1200))
        rids = {int(eid.split(":", 1)[1]) for eid in stored}
        base = 700000  # base % 7 == 0, so day 0 covers the 400-record bucket
        counts = Counter()
        for offset in range(14):
            today = date.fromordinal(base + offset)
            source, adapter, urls = self.make_adapter(
                today=today, stored_ids=stored)
            adapter.fetch(source, None)
            got = requested_rids(urls)
            counts.update(got)
            if offset >= 7:
                continue
            due = {rid for rid in rids if rid % 7 == (base + offset) % 7}
            self.assertEqual(set(got), due)
        self.assertEqual(counts, Counter({rid: 2 for rid in rids}))

    def test_non_police_due_record_is_retracted(self):
        today = date.fromordinal(700001)  # ordinal % 7 == 1
        bodies = {
            reply_url(1): REPLY_OTHER_BUREAU,
            reply_url(8): REPLY_POLICE,
            reply_url(15): REPLY_NO_HTITLE,
            reply_url(22): RuntimeError("boom"),
        }
        stored = ["tpe-dq-qa:1", "tpe-dq-qa:8", "tpe-dq-qa:15",
                  "tpe-dq-qa:22", "tpe-dq-qa:2"]
        source, adapter, urls = self.make_adapter(
            today=today, stored_ids=stored, bodies=bodies)
        adapter.fetch(source, None)
        self.assertEqual(adapter.retracted_ids, ["tpe-dq-qa:1"])
        self.assertNotIn(reply_url(2), urls)

    def test_record_read_from_list_pages_is_not_requested_twice(self):
        today = date.fromordinal(700002)  # ordinal % 7 == 555 % 7 == 2
        bodies = {
            POLICE_LIST_URL: LIST_PAGE,
            VIEWER_1_URL: viewer_html(555),
            reply_url(555): REPLY_POLICE,
        }
        source, adapter, urls = self.make_adapter(
            today=today, stored_ids=["tpe-dq-qa:555"], bodies=bodies)
        adapter.fetch(source, None)
        self.assertEqual(urls.count(reply_url(555)), 1)

    def test_other_failures_do_not_stop_reread(self):
        bodies = {reply_url(7 * k): requests.exceptions.HTTPError("x")
                  for k in range(1, 7)}
        bodies[reply_url(49)] = REPLY_POLICE
        today = date.fromordinal(700000)  # ordinal % 7 == 0
        stored = ["tpe-dq-qa:" + str(7 * k) for k in range(1, 8)]
        source, adapter, urls = self.make_adapter(
            today=today, stored_ids=stored, bodies=bodies)
        adapter.fetch(source, None)
        self.assertEqual(requested_rids(urls), [7, 14, 21, 28, 35, 42, 49])

    def test_five_consecutive_connection_errors_stop_reread(self):
        bodies = {reply_url(7 * k): requests.exceptions.ConnectionError("down")
                  for k in range(1, 8)}
        today = date.fromordinal(700000)  # ordinal % 7 == 0
        stored = ["tpe-dq-qa:" + str(7 * k) for k in range(1, 8)]
        source, adapter, urls = self.make_adapter(
            today=today, stored_ids=stored, bodies=bodies)
        adapter.fetch(source, None)
        self.assertEqual(requested_rids(urls), [7, 14, 21, 28, 35])
        summary = [w for w in adapter.warnings
                   if w.startswith("TPE QA stored re-read:")]
        self.assertEqual(len(summary), 1)
        self.assertIn("0 of 7 due today", summary[0])
        self.assertIn("5 failed", summary[0])

    def test_no_reread_without_today(self):
        source, adapter, urls = self.make_adapter(
            today=None, stored_ids=["tpe-dq-qa:1"])
        adapter.fetch(source, None)
        self.assertFalse(any(url.startswith(REPLY_PREFIX) for url in urls))
        self.assertFalse(any("stored re-read" in w for w in adapter.warnings))

    def test_no_reread_in_backfill(self):
        source, adapter, urls = self.make_adapter(
            today=None, stored_ids=["tpe-dq-qa:1"], backfill=True)
        adapter.fetch(source, None)
        self.assertFalse(any(url.startswith(REPLY_PREFIX) for url in urls))
        self.assertFalse(any("stored re-read" in w for w in adapter.warnings))

    def test_no_reread_without_stored_ids(self):
        source, adapter, urls = self.make_adapter(
            today=date.fromordinal(700001))
        adapter.fetch(source, None)
        self.assertFalse(any("stored re-read" in w for w in adapter.warnings))

    def test_malformed_stored_ids_are_ignored(self):
        stored = ["tpe-dq-qa:abc", "tpe-dq-qa:", "tpe-dq-qa:１２３",
                  "tpe-dq-qa:1x", "other:1"]
        source, adapter, urls = self.make_adapter(
            today=date.fromordinal(700001), stored_ids=stored)
        adapter.fetch(source, None)
        self.assertFalse(any(url.startswith(REPLY_PREFIX) for url in urls))


class RereadEndToEndTests(unittest.TestCase):
    def setUp(self):
        self.store = SqliteStore(":memory:")
        self.addCleanup(self.store.close)
        self.store.apply_schema()
        self.source = qa_source(copy.deepcopy(TPE))

    def test_reread_deletes_confirmed_non_police_records(self):
        records = ([qa_record(7 * k) for k in range(1, 173)]
                   + [qa_record(1211), qa_record(1205)])
        result = load(self.store, self.source, SeedAdapter(records),
                      runner=self.source["runner"])
        self.assertEqual(result["status"], "OK")
        self.assertEqual(len(self.store.external_ids(
            self.source["national_source_id"])), 174)
        bodies = {POLICE_LIST_URL: LIST_PAGE,
                  VIEWER_1_URL: viewer_html(999),
                  reply_url(999): REPLY_POLICE,
                  reply_url(1211): REPLY_POLICE}
        for k in range(1, 173):
            bodies[reply_url(7 * k)] = REPLY_OTHER_BUREAU
        adapter = TpeDqQaAdapter(
            self.source, session=Mock(headers={}),
            today=date.fromordinal(700000),  # ordinal % 7 == 0
            stored_ids=self.store.external_ids(
                self.source["national_source_id"]))
        patcher = patch.object(
            adapter, "response",
            side_effect=lambda url, **kw: Mock(
                content=bodies.get(url, EMPTY_PAGE).encode("utf-8")))
        patcher.start()
        self.addCleanup(patcher.stop)
        result = load(self.store, self.source, adapter,
                      runner=self.source["runner"])
        self.assertEqual(result["status"], "OK")
        self.assertEqual(result["deleted"], 172)
        self.assertLess(result["rows_written"], 99000)
        remaining = self.store.external_ids(self.source["national_source_id"])
        self.assertIn("tpe-dq-qa:1211", remaining)
        self.assertIn("tpe-dq-qa:1205", remaining)
        self.assertEqual(len(remaining), 3)


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_tpe_qa_reread", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncStoredIdsTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()
        self.store = SqliteStore(":memory:")
        self.addCleanup(self.store.close)
        self.store.apply_schema()

    def seed(self, source_id, *external_ids):
        statements = [
            "INSERT INTO sources (source_id,provider,official_authority,"
            "jurisdiction,runner,rights_class,license,robots_status,"
            "registry_sha256,updated_at) VALUES (" + sql_value(source_id)
            + ",'p','a','j','r','c','l','s','h','t');"]
        for external_id in external_ids:
            statements.append(
                "INSERT INTO records (source_id,kind,external_id,title,"
                "official_url,fetched_at,content_sha256,rights_class) VALUES ("
                + sql_value(source_id) + ",'council_qa',"
                + sql_value(external_id)
                + ",'t','https://gaz.tcc.gov.tw/pdf/x','f','h','c');")
        self.store.execute_batch("\n".join(statements))

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"tpe_qa": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-COUNCIL-TPE-QA": "tpe_qa"}), \
                patch.object(self.cli, "SqliteStore",
                             lambda path: self.store), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-TPE-QA", "status": "OK",
                    "exit_code": 0, "warnings": []}) as load_call, \
                patch.dict(self.cli.os.environ,
                           {"NATIONAL_RUNNER": TPE["runner"]}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor, load_call

    def test_daily_run_passes_stored_ids_of_this_source_only(self):
        self.seed("N-COUNCIL-TPE-QA", "tpe-dq-qa:20", "tpe-dq-qa:3")
        self.seed("N-OTHER", "tpe-dq-qa:5")
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TPE-QA"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        kwargs = constructor.call_args.kwargs
        self.assertEqual(kwargs["stored_ids"],
                         ["tpe-dq-qa:20", "tpe-dq-qa:3"])
        load_call.assert_called_once()

    def test_dry_run_passes_no_stored_ids(self):
        self.seed("N-COUNCIL-TPE-QA", "tpe-dq-qa:3")
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TPE-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertNotIn("stored_ids", constructor.call_args.kwargs)
        load_call.assert_called_once()

    def test_backfill_passes_no_stored_ids(self):
        self.seed("N-COUNCIL-TPE-QA", "tpe-dq-qa:3")
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TPE-QA", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertEqual(constructor.call_args.kwargs, {"backfill": True})
        load_call.assert_called_once()


if __name__ == "__main__":
    unittest.main()
