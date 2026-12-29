"""Stored records are deleted when a re-read shows they were never police replies."""
import copy
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.fixture import FixtureAdapter
from national.adapters.tpe_dq_qa import TpeDqQaAdapter, qa_source
from national.loader import load
from national.store import ROOT, SqliteStore
from national.tcc_dq import POLICE_LIST_URL

FIXTURE = ROOT / "tests/fixtures/national/txg.json"
REGISTRY = json.loads((ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))
SOURCE = next(s for s in REGISTRY["sources"] if s["national_source_id"] == "N-COUNCIL-TXG")
TPE = next(s for s in REGISTRY["sources"] if s["national_source_id"] == "N-COUNCIL-TPE")

PAGE = """
<ul>
<li><span class="num">1</span><span class="date">115-12-01</span><span class="dept">警政衛生</span><span class="dept">第14屆第6次定期大會</span><a href="/pdf/index/doc_viewer.html?dataIndex=1&amp;fromPage=1" title="食品衛生抽驗"><span class="taghover">食品衛生抽驗</span></a><div class="readset"><p>摘要一</p></div><span class="starpage">徐 立信</span></li>
<li><span class="num">2</span><span class="date">115-12-01</span><span class="dept">警政衛生</span><span class="dept">第14屆第6次定期大會</span><a href="/pdf/index/doc_viewer.html?dataIndex=2&amp;fromPage=1" title="警察勤務人力"><span class="taghover">警察勤務人力</span></a><div class="readset"><p>摘要二</p></div><span class="starpage">王 閔生</span></li>
<li><span class="num">3</span><span class="date">115-12-01</span><span class="dept">警政衛生</span><span class="dept">第14屆第6次定期大會</span><a href="/pdf/index/doc_viewer.html?dataIndex=3&amp;fromPage=1" title="市容管理"><span class="taghover">市容管理</span></a><div class="readset"><p>摘要三</p></div><span class="starpage">陳 重文</span></li>
<li><span class="num">4</span><span class="date">115-12-01</span><span class="dept">警政衛生</span><span class="dept">第14屆第6次定期大會</span><a href="/pdf/index/doc_viewer.html?dataIndex=4&amp;fromPage=1" title="公園維護"><span class="taghover">公園維護</span></a><div class="readset"><p>摘要四</p></div><span class="starpage">李 小明</span></li>
</ul>
"""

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


def viewer_url(index):
    return ("https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html"
            "?dataIndex=" + str(index) + "&fromPage=1")


def reply_url(rid):
    return "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=" + str(rid)


def dispatcher():
    bodies = {
        POLICE_LIST_URL: PAGE,
        viewer_url(1): '<a href="javascript:doReply(\'901\')">市府答覆文</a>',
        viewer_url(2): '<a href="javascript:doReply(\'902\')">市府答覆文</a>',
        viewer_url(3): '<a href="javascript:doReply(\'903\')">市府答覆文</a>',
        viewer_url(4): '<a href="javascript:doReply(\'904\')">市府答覆文</a>',
        reply_url(901): REPLY_OTHER_BUREAU,
        reply_url(902): REPLY_POLICE,
        reply_url(903): REPLY_NO_HTITLE,
        reply_url(904): RuntimeError("boom"),
    }

    def respond(url, **kwargs):
        body = bodies.get(url, "<html></html>")
        if isinstance(body, Exception):
            raise body
        return Mock(content=body.encode("utf-8"))

    return respond


class RetractedRecordsTests(unittest.TestCase):
    def setUp(self):
        self.store = SqliteStore(":memory:")
        self.addCleanup(self.store.close)
        self.store.apply_schema()
        self.source = copy.deepcopy(SOURCE)
        self.adapter = FixtureAdapter(FIXTURE)

    def run_load(self, **kwargs):
        return load(self.store, self.source, self.adapter,
                    runner="github-actions", **kwargs)

    def stored_ids(self, source_id=None):
        source_id = source_id or self.source["national_source_id"]
        return {row["external_id"] for row in self.store.query(
            "SELECT external_id FROM records WHERE source_id='"
            + source_id + "'")}

    def test_retracts_record_that_rereads_as_not_police(self):
        self.assertEqual(self.run_load()["changed"], 3)
        self.adapter.records = self.adapter.records[1:]
        self.adapter.retracted_ids = ["fixture-txg-001"]
        result = self.run_load()
        self.assertEqual((result["status"], result["deleted"]), ("OK", 1))
        self.assertEqual(self.stored_ids(),
                         {"fixture-txg-002", "fixture-txg-003"})

    def test_same_external_id_under_another_source_is_kept(self):
        other = copy.deepcopy(self.source)
        other["national_source_id"] = "N-TEST-OTHER"
        load(self.store, other, FixtureAdapter(FIXTURE), runner="github-actions")
        self.run_load()
        self.adapter.records = self.adapter.records[1:]
        self.adapter.retracted_ids = ["fixture-txg-001"]
        self.assertEqual(self.run_load()["deleted"], 1)
        self.assertEqual(self.stored_ids(),
                         {"fixture-txg-002", "fixture-txg-003"})
        self.assertEqual(len(self.stored_ids("N-TEST-OTHER")), 3)

    def test_unstored_id_is_ignored_without_error(self):
        self.run_load()
        self.adapter.retracted_ids = ["tpe-dq-qa:999", "never-stored"]
        result = self.run_load()
        self.assertEqual((result["status"], result["error"]), ("OK", None))
        self.assertFalse(result.get("deleted"))
        self.assertEqual(len(self.stored_ids()), 3)

    def test_id_returned_as_record_is_kept(self):
        self.run_load()
        self.adapter.retracted_ids = ["fixture-txg-001"]
        result = self.run_load()
        self.assertFalse(result.get("deleted"))
        self.assertEqual(len(self.stored_ids()), 3)

    def test_dry_run_deletes_nothing(self):
        self.run_load()
        self.adapter.records = self.adapter.records[1:]
        self.adapter.retracted_ids = ["fixture-txg-001"]
        output = []
        result = self.run_load(dry_run=True, emit=output.append)
        self.assertEqual(result["status"], "OK")
        self.assertFalse(result.get("deleted"))
        self.assertEqual(len(self.stored_ids()), 3)

    def test_adapter_without_retracted_ids_behaves_as_before(self):
        self.assertEqual(self.run_load()["changed"], 3)
        result = self.run_load()
        self.assertEqual((result["status"], result["changed"]), ("OK", 0))
        self.assertNotIn("deleted", result)
        self.assertEqual(len(self.stored_ids()), 3)

    def test_tpe_dq_qa_marks_confirmed_non_police_replies_for_retraction(self):
        source = qa_source(copy.deepcopy(TPE))
        adapter = TpeDqQaAdapter(source, session=Mock(headers={}))
        patcher = patch.object(adapter, "response", side_effect=dispatcher())
        patcher.start()
        self.addCleanup(patcher.stop)
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(adapter.retracted_ids, ["tpe-dq-qa:901"])
        self.assertEqual([record["external_id"] for record in records],
                         ["tpe-dq-qa:902"])
        self.assertTrue(any("docReply fetch failed" in warning
                            for warning in adapter.warnings))


if __name__ == "__main__":
    unittest.main()
