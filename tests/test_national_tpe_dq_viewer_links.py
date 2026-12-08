"""Tests for Taipei 書面質詢 doc_viewer links becoming stable official_url values."""
import copy
import json
import unittest
from unittest.mock import Mock, patch

from intel_v2 import http_fetch
from national.adapters.tpe_dq_catalog import TpeDqCatalogAdapter, catalog_source
from national.loader import normalize
from national.store import ROOT
from national.tcc_dq import POLICE_LIST_URL, dq_catalog_records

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
VIEWER_TWO = '<a href="/pdf/viewer.html?id=ef34">AQ1150001235</a>'
VIEWER_URL_ONE = (
    "https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html?dataIndex=1&fromPage=1")
VIEWER_URL_TWO = (
    "https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html?dataIndex=2&fromPage=1")


def dispatcher(viewer_one=VIEWER_ONE, urls=None):
    bodies = {
        POLICE_LIST_URL: PAGE,
        VIEWER_URL_ONE: viewer_one,
        VIEWER_URL_TWO: VIEWER_TWO,
    }

    def respond(url, **kwargs):
        if urls is not None:
            urls.append(url)
        body = bodies.get(url, "<html></html>")
        if isinstance(body, Exception):
            raise body
        return Mock(content=body.encode("utf-8"))

    return respond


class TpeDqViewerLinkTests(unittest.TestCase):
    def adapter(self, respond):
        source = catalog_source(copy.deepcopy(SOURCES["N-COUNCIL-TPE"]))
        adapter = TpeDqCatalogAdapter(source, session=Mock(headers={}))
        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter

    def test_viewer_requests_in_order_and_link_records(self):
        urls = []
        source, adapter = self.adapter(dispatcher(urls=urls))
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(urls, [
            POLICE_LIST_URL,
            VIEWER_URL_ONE,
            VIEWER_URL_TWO,
            POLICE_LIST_URL + "&currentPage=2",
        ])
        self.assertEqual(records[0]["official_url"],
                         "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=555")
        self.assertEqual(records[1]["official_url"],
                         "https://gaz.tcc.gov.tw/pdf/viewer.html?id=ef34")
        for record in records:
            normalize(source, record)
            for key in ("reply_url", "question_pdf_url", "viewer_path"):
                self.assertNotIn(key, record)

    def test_viewer_error_warns_and_falls_back_to_list_url(self):
        source, adapter = self.adapter(
            dispatcher(viewer_one=RuntimeError("viewer boom")))
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records[0]["official_url"], POLICE_LIST_URL)
        self.assertEqual(records[1]["official_url"],
                         "https://gaz.tcc.gov.tw/pdf/viewer.html?id=ef34")
        self.assertTrue(
            any("doc_viewer" in warning for warning in adapter.warnings))

    def test_viewer_robots_disallowed_propagates(self):
        _, adapter = self.adapter(
            dispatcher(viewer_one=http_fetch.RobotsDisallowed("x")))
        with self.assertRaises(http_fetch.RobotsDisallowed):
            adapter.fetch(adapter.source, None)


class OfficialUrlSelectionTests(unittest.TestCase):
    def test_official_url_only_accepts_gaz_viewer_links(self):
        base = {
            "title": "書面質詢標題",
            "is_police_dept": True,
            "date": "2026-10-13",
            "councilor": "徐立信",
            "session": "第14屆第6次定期大會",
        }
        foreign = dict(base, reply_url="https://evil.example/pdf/docReply.html?rid=1",
                       question_pdf_url=None)
        viewer = dict(base, title="另一則質詢", councilor="王閔生", reply_url=None,
                      question_pdf_url="https://gaz.tcc.gov.tw/pdf/viewer.html?id=a1")
        records = dq_catalog_records([foreign, viewer])
        self.assertEqual(len(records), 2)
        self.assertEqual(records[0]["official_url"], POLICE_LIST_URL)
        self.assertEqual(records[1]["official_url"],
                         "https://gaz.tcc.gov.tw/pdf/viewer.html?id=a1")


if __name__ == "__main__":
    unittest.main()
