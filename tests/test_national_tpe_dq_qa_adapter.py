"""Tests for Taipei 書面質詢 docReply pages becoming council_qa records."""
import copy
import json
import unittest
from unittest.mock import Mock, patch

from intel_v2 import http_fetch
from national.adapters.tpe_dq_qa import QA_SOURCE_ID, TpeDqQaAdapter, qa_source
from national.loader import normalize
from national.store import ROOT
from national.tcc_dq import POLICE_LIST_URL

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PAGE = """
<ul>
<li><span class="num">1</span><span class="date">115-10-13</span><span class="dept">警政衛生</span><span class="dept">第14屆第6次定期大會</span><a href="/pdf/index/doc_viewer.html?dataIndex=1&amp;fromPage=1" title="關於萬華分局搜索…"><span class="taghover">關於萬華分局搜索…</span></a><div class="readset"><p>摘要文字</p></div><span class="starpage">徐 立信</span></li>
<li><span class="num">2</span><span class="date">115-10-12</span><span class="dept">警政衛生</span><span class="dept">第14屆第6次定期大會</span><a href="/pdf/index/doc_viewer.html?dataIndex=2&amp;fromPage=1" title="警察勤務人力配置"><span class="taghover">警察勤務人力配置</span></a><div class="readset"><p>另一則摘要</p></div><span class="starpage">王 閔生</span></li>
<li><span class="num">3</span><span class="date">115-10-11</span><span class="dept">工務</span><span class="dept">第14屆第6次定期大會</span><a href="/pdf/index/doc_viewer.html?dataIndex=3&amp;fromPage=1" title="道路養護進度"><span class="taghover">道路養護進度</span></a><div class="readset"><p>工務摘要</p></div><span class="starpage">陳 重文</span></li>
</ul>
"""

VIEWER_ONE = ('<a href="/pdf/viewer.html?id=ab12cd">AQ1150001234</a>'
              '<a href="javascript:doReply(\'555\')">市府答覆文</a>')
VIEWER_TWO = ('<a href="/pdf/viewer.html?id=ef34">AQ1150001235</a>'
              '<a href="javascript:doReply(\'556\')">市府答覆文</a>')
VIEWER_URL_ONE = (
    "https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html?dataIndex=1&fromPage=1")
VIEWER_URL_TWO = (
    "https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html?dataIndex=2&fromPage=1")

REPLY_555_URL = "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=555"
REPLY_556_URL = "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=556"
REPLY_555 = ('<section class="cp"><div id="htitle">臺北市政府 函 '
             '民國115年06月02日府授警行字第 1153012345 號函答覆</div>'
             '<div class="cptable">主旨：有關分局搜索案，復如說明。</div></section>')
REPLY_556 = ('<section class="cp"><div id="htitle">臺北市政府 函 '
             '民國115年06月03日府授衛健字第1153000001號函答覆</div>'
             '<div class="cptable">主旨：有關社區衛生宣導案，復如說明。</div></section>')


def dispatcher(reply_555=REPLY_555, urls=None):
    bodies = {
        POLICE_LIST_URL: PAGE,
        VIEWER_URL_ONE: VIEWER_ONE,
        VIEWER_URL_TWO: VIEWER_TWO,
        REPLY_555_URL: reply_555,
        REPLY_556_URL: REPLY_556,
    }

    def respond(url, **kwargs):
        if urls is not None:
            urls.append(url)
        body = bodies.get(url, "<html></html>")
        if isinstance(body, Exception):
            raise body
        return Mock(content=body.encode("utf-8"))

    return respond


class TpeDqQaAdapterTests(unittest.TestCase):
    def adapter(self, respond):
        source = qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TPE"]))
        adapter = TpeDqQaAdapter(source, session=Mock(headers={}))
        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter

    def test_fetches_lists_viewers_then_replies_and_builds_police_record(self):
        urls = []
        source, adapter = self.adapter(dispatcher(urls=urls))
        records, cursor = adapter.fetch(source, None)
        self.assertEqual(urls, [
            POLICE_LIST_URL,
            VIEWER_URL_ONE,
            VIEWER_URL_TWO,
            POLICE_LIST_URL + "&currentPage=2",
            REPLY_555_URL,
            REPLY_556_URL,
        ])
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertEqual(record["external_id"], "tpe-dq-qa:555")
        self.assertEqual(record["official_url"], REPLY_555_URL)
        self.assertEqual(record["proposer"], "徐立信")
        self.assertEqual(record["authority"], "臺北市政府警察局")
        self.assertTrue(record["outcome"].startswith("有關分局搜索案"))
        normalized = normalize(source, record)
        self.assertEqual(normalized["source_id"], "N-COUNCIL-TPE-QA")

    def test_reply_fetch_error_warns_and_skips(self):
        source, adapter = self.adapter(
            dispatcher(reply_555=RuntimeError("boom")))
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertTrue(
            any("docReply" in warning for warning in adapter.warnings))

    def test_reply_robots_disallowed_propagates(self):
        _, adapter = self.adapter(
            dispatcher(reply_555=http_fetch.RobotsDisallowed("x")))
        with self.assertRaises(http_fetch.RobotsDisallowed):
            adapter.fetch(adapter.source, None)

    def test_cursor_rejected(self):
        source, adapter = self.adapter(dispatcher())
        for cursor in (1, 31, True, "2"):
            with self.subTest(cursor=cursor), self.assertRaises(ValueError):
                adapter.fetch(source, cursor)

    def test_qa_source_fields(self):
        source = qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TPE"]))
        self.assertEqual(source["national_source_id"], "N-COUNCIL-TPE-QA")
        self.assertIn("proposer", source["public_fields"])
        self.assertIn("outcome", source["public_fields"])
        self.assertIn("/pdf/docReply.html", TpeDqQaAdapter.REQUEST_PATHS)
        with self.assertRaises(ValueError):
            qa_source(SOURCES["N-COUNCIL-TAO"])


if __name__ == "__main__":
    unittest.main()
