"""The 7-day stored re-read also corrects stale Taipei QA outcome quotes."""
import contextlib
import copy
import importlib.util
import io
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch

from national.adapters.tpe_dq_qa import TpeDqQaAdapter, qa_source
from national.loader import load
from national.store import ROOT, SqliteStore, sql_value
from national.tcc_dq import POLICE_LIST_URL

REGISTRY = json.loads((ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))
TPE = next(s for s in REGISTRY["sources"] if s["national_source_id"] == "N-COUNCIL-TPE")

EMPTY_PAGE = "<html></html>"
REPLY_PREFIX = "https://gaz.tcc.gov.tw/pdf/docReply.html?rid="
POLICE_QUOTE = "本府警察局持續強化艋舺公園秩序維護。"
STALE_QUOTE = "本府社會局每週派社工訪視。"

# A joint city letter: 社會局 answers point 二, 警察局 answers point 三.
REPLY_JOINT = (
    "<section class='cp'><div id='htitle'>臺北市政府 "
    "民國115年12月20日府授社工1150159142號函答覆</div>"
    "<div class='cptable'>說明：一、復貴會115年12月14日議詢警字第11508001210號函。"
    "二、本府社會局每週派社工訪視。"
    "三、本府警察局持續強化艋舺公園秩序維護。</div></section>")
REPLY_HEALTH = (
    "<section class='cp'><div id='htitle'>臺北市政府 "
    "民國115年12月20日府授衛食藥1150159606號</div>"
    "<div class='cptable'>說明：一、本府衛生局辦理抽驗。</div></section>")
REPLY_NO_HTITLE = ("<section class='cp'>"
                   "<div class='cptable'>說明：一、本府都發局辦理。</div></section>")
REPLY_POLICE = (
    '<section class="cp"><div id="htitle">臺北市政府 函 '
    '民國115年12月21日府授警督字第1150000001號</div>'
    '<div class="cptable">主旨：有關警察勤務人力案，復如說明。</div></section>')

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


def stored_row(outcome):
    return {"title": "某議員問警察局：艋舺公園秩序",
            "case_number": "書面質詢 第14屆第6次定期大會",
            "event_date": "2026-12-01",
            "proposer": "某議員",
            "outcome": outcome}


def stale_record(rid, outcome):
    return {"kind": "council_qa",
            "external_id": "tpe-dq-qa:" + str(rid),
            "title": "某議員問警察局：艋舺公園秩序",
            "case_number": "書面質詢 第14屆第6次定期大會",
            "event_date": "2026-12-01",
            "proposer": "某議員",
            "authority": "臺北市政府警察局",
            "outcome": outcome,
            "official_url": reply_url(rid)}


class SeedAdapter:
    def __init__(self, records):
        self.records = records
        self.warnings = []

    def fetch(self, source, cursor):
        return self.records, None


class RereadQuoteTests(unittest.TestCase):
    def make_adapter(self, today=None, stored_ids=None, stored_rows=None,
                     bodies=None):
        source = qa_source(copy.deepcopy(TPE))
        adapter = TpeDqQaAdapter(
            source, session=Mock(headers={}), today=today,
            stored_ids=stored_ids, stored_rows=stored_rows)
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

    def test_joint_reply_corrects_other_bureau_quote(self):
        external_id = "tpe-dq-qa:7"
        stored = stored_row(STALE_QUOTE)
        source, adapter, urls = self.make_adapter(
            today=date.fromordinal(700000), stored_ids=[external_id],
            stored_rows={external_id: stored},
            bodies={reply_url(7): REPLY_JOINT})
        records, _ = adapter.fetch(source, None)
        found = [record for record in records
                 if record["external_id"] == external_id]
        self.assertEqual(len(found), 1)
        record = found[0]
        self.assertTrue(record["outcome"].startswith("本府警察局持續強化"))
        self.assertEqual(record["title"], stored["title"])
        self.assertEqual(record["case_number"], stored["case_number"])
        self.assertEqual(record["event_date"], stored["event_date"])
        self.assertEqual(record["proposer"], stored["proposer"])
        self.assertEqual(record["authority"], "臺北市政府警察局")
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["official_url"], reply_url(7))
        self.assertNotIn(external_id, adapter.retracted_ids)
        self.assertIn("TPE QA stored re-read: 1 quotes corrected",
                      adapter.warnings)

    def test_same_quote_returns_no_record(self):
        external_id = "tpe-dq-qa:7"
        source, adapter, urls = self.make_adapter(
            today=date.fromordinal(700000), stored_ids=[external_id],
            stored_rows={external_id: stored_row(POLICE_QUOTE)},
            bodies={reply_url(7): REPLY_JOINT})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertFalse(any("quotes corrected" in warning
                             for warning in adapter.warnings))

    def test_non_police_page_is_still_retracted(self):
        external_id = "tpe-dq-qa:14"
        source, adapter, urls = self.make_adapter(
            today=date.fromordinal(700000), stored_ids=[external_id],
            stored_rows={external_id: stored_row("本府衛生局辦理抽驗。")},
            bodies={reply_url(14): REPLY_HEALTH})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(adapter.retracted_ids, [external_id])
        self.assertEqual(records, [])

    def test_missing_htitle_and_download_error_change_nothing(self):
        stored_ids = ["tpe-dq-qa:21", "tpe-dq-qa:28"]
        source, adapter, urls = self.make_adapter(
            today=date.fromordinal(700000), stored_ids=stored_ids,
            stored_rows={external_id: stored_row(STALE_QUOTE)
                         for external_id in stored_ids},
            bodies={reply_url(21): REPLY_NO_HTITLE,
                    reply_url(28): RuntimeError("boom")})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertEqual(adapter.retracted_ids, [])

    def test_stored_ids_only_returns_no_correction(self):
        source, adapter, urls = self.make_adapter(
            today=date.fromordinal(700000), stored_ids=["tpe-dq-qa:7"],
            bodies={reply_url(7): REPLY_JOINT})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertFalse(any("quotes corrected" in warning
                             for warning in adapter.warnings))


class RereadQuoteEndToEndTests(unittest.TestCase):
    def setUp(self):
        self.store = SqliteStore(":memory:")
        self.addCleanup(self.store.close)
        self.store.apply_schema()
        self.source = qa_source(copy.deepcopy(TPE))

    def run_adapter(self, bodies):
        adapter = TpeDqQaAdapter(
            self.source, session=Mock(headers={}),
            today=date.fromordinal(700000),  # ordinal % 7 == 0
            stored_ids=self.store.external_ids(
                self.source["national_source_id"]),
            stored_rows=self.store.stored_rows(
                self.source["national_source_id"]))
        patcher = patch.object(
            adapter, "response",
            side_effect=lambda url, **kw: Mock(
                content=bodies.get(url, EMPTY_PAGE).encode("utf-8")))
        patcher.start()
        self.addCleanup(patcher.stop)
        return load(self.store, self.source, adapter,
                    runner=self.source["runner"])

    def test_store_row_quote_is_corrected_once(self):
        result = load(self.store, self.source,
                      SeedAdapter([stale_record(7, STALE_QUOTE)]),
                      runner=self.source["runner"])
        self.assertEqual(result["status"], "OK")
        bodies = {POLICE_LIST_URL: LIST_PAGE,
                  VIEWER_1_URL: viewer_html(999),
                  reply_url(999): REPLY_POLICE,
                  reply_url(7): REPLY_JOINT}
        result = self.run_adapter(bodies)
        self.assertEqual(result["status"], "OK")
        rows = self.store.stored_rows(self.source["national_source_id"])
        self.assertEqual(rows["tpe-dq-qa:7"]["outcome"], POLICE_QUOTE)
        ids = self.store.external_ids(self.source["national_source_id"])
        self.assertEqual(ids.count("tpe-dq-qa:7"), 1)
        result = self.run_adapter(bodies)
        self.assertEqual(result["status"], "OK")
        self.assertEqual(result["changed"], 0)


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_tpe_qa_reread_quote", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncStoredRowsTests(unittest.TestCase):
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

    def test_daily_run_passes_stored_rows(self):
        self.seed("N-COUNCIL-TPE-QA", "tpe-dq-qa:20", "tpe-dq-qa:3")
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TPE-QA"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        kwargs = constructor.call_args.kwargs
        self.assertEqual(kwargs["stored_rows"], {
            "tpe-dq-qa:20": {"title": "t", "case_number": None,
                             "event_date": None, "proposer": None,
                             "outcome": None},
            "tpe-dq-qa:3": {"title": "t", "case_number": None,
                            "event_date": None, "proposer": None,
                            "outcome": None}})
        load_call.assert_called_once()

    def test_dry_run_passes_no_stored_rows(self):
        self.seed("N-COUNCIL-TPE-QA", "tpe-dq-qa:3")
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TPE-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertNotIn("stored_rows", constructor.call_args.kwargs)
        self.assertNotIn("stored_ids", constructor.call_args.kwargs)
        load_call.assert_called_once()

    def test_backfill_passes_no_stored_rows(self):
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
