"""Tests for failed list/rotation page fetches in daily Taipei QA syncs."""
import copy
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch

from intel_v2 import http_fetch
from national.adapters.tpe_dq_catalog import page_url
from national.adapters.tpe_dq_qa import TpeDqQaAdapter, qa_source
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

EMPTY_PAGE = "<html></html>"
ROTATION_DAY_0 = date.fromordinal(117 * 6000)  # ordinal % 117 == 0 -> page 4

VIEWER_URL_1 = (
    "https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html?dataIndex=1&fromPage=1")
VIEWER_URL_40 = (
    "https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html?dataIndex=40&fromPage=4")
REPLY_555_URL = "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=555"
REPLY_888_URL = "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=888"


def row(num, date, title, councilor, data_index, from_page):
    return (
        f'<li><span class="num">{num}</span><span class="date">{date}</span>'
        '<span class="dept">警政衛生</span>'
        '<span class="dept">第14屆第6次定期大會</span>'
        f'<a href="/pdf/index/doc_viewer.html?dataIndex={data_index}'
        f'&amp;fromPage={from_page}" title="{title}">'
        f'<span class="taghover">{title}</span></a>'
        '<div class="readset"><p>摘要文字</p></div>'
        f'<span class="starpage">{councilor}</span></li>'
    )


def page(*rows):
    return "<ul>" + "".join(rows) + "</ul>"


PAGE_1 = page(row(1, "115-10-13", "關於萬華分局搜索", "徐 立信", 1, 1))
PAGE_2 = page(row(2, "115-10-12", "警察勤務人力配置", "王 閔生", 2, 2))
PAGE_3 = page(row(3, "115-10-11", "路口監視器覆蓋率", "陳 重文", 3, 3))
PAGE_4 = page(row(4, "115-09-20", "分局受理報案流程", "李 安安", 40, 4))

VIEWER_1 = '<a href="javascript:doReply(\'555\')">市府答覆文</a>'
VIEWER_40 = '<a href="javascript:doReply(\'888\')">市府答覆文</a>'

REPLY_555 = ('<section class="cp"><div id="htitle">臺北市政府 函 '
             '民國115年06月02日府授警行字第1153012345號</div>'
             '<div class="cptable">主旨：有關分局搜索案，復如說明。</div></section>')
REPLY_888 = ('<section class="cp"><div id="htitle">臺北市政府 函 '
             '民國115年05月20日府授警行字第1153011999號</div>'
             '<div class="cptable">主旨：有關受理報案流程案，復如說明。</div></section>')

BODIES = {
    page_url(1): PAGE_1,
    page_url(2): PAGE_2,
    page_url(3): PAGE_3,
    page_url(4): PAGE_4,
    VIEWER_URL_1: VIEWER_1,
    VIEWER_URL_40: VIEWER_40,
    REPLY_555_URL: REPLY_555,
    REPLY_888_URL: REPLY_888,
}


class TpeDqQaPageFailureTests(unittest.TestCase):
    def adapter(self, today=None, failures=None):
        source = qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TPE"]))
        adapter = TpeDqQaAdapter(
            source, session=Mock(headers={}), today=today)
        urls = []
        failing = failures or {}

        def respond(url, **kw):
            urls.append(url)
            if url in failing:
                raise failing[url]
            body = BODIES.get(url, EMPTY_PAGE)
            return Mock(content=body.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, urls

    def test_rotation_page_timeout_keeps_page_one_records(self):
        source, adapter, _ = self.adapter(
            today=ROTATION_DAY_0,
            failures={page_url(4): TimeoutError("timed out")})
        records, cursor = adapter.fetch(source, None)
        self.assertEqual(
            [record["external_id"] for record in records],
            ["tpe-dq-qa:555"])
        self.assertIsNone(cursor)
        self.assertIn("TPE QA rotation page 4 fetch failed",
                      adapter.warnings)
        self.assertTrue(any(
            warning.startswith("TPE QA rotation page 4 of")
            for warning in adapter.warnings))

    def test_list_page_two_failure_keeps_page_one_records(self):
        source, adapter, urls = self.adapter(
            failures={page_url(2): RuntimeError("boom")})
        records, cursor = adapter.fetch(source, None)
        self.assertEqual(
            [record["external_id"] for record in records],
            ["tpe-dq-qa:555"])
        self.assertNotIn(page_url(3), urls)
        self.assertIn("TPE QA list page 2 fetch failed", adapter.warnings)
        self.assertIsNone(cursor)

    def test_robots_disallowed_on_rotation_page_propagates(self):
        source, adapter, _ = self.adapter(
            today=ROTATION_DAY_0,
            failures={page_url(4): http_fetch.RobotsDisallowed("blocked")})
        with self.assertRaises(http_fetch.RobotsDisallowed):
            adapter.fetch(source, None)

    def test_page_one_failure_still_raises(self):
        source, adapter, _ = self.adapter(
            failures={page_url(1): TimeoutError("timed out")})
        with self.assertRaises(TimeoutError):
            adapter.fetch(source, None)


if __name__ == "__main__":
    unittest.main()
