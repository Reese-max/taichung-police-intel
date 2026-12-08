"""Tests for the resumable older-page backfill of the Taipei QA adapter."""
import copy
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.tpe_dq_catalog import page_url
from national.adapters.tpe_dq_qa import TpeDqQaAdapter, qa_source
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

EMPTY_PAGE = "<html></html>"

VIEWER_URL_1 = (
    "https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html?dataIndex=1&fromPage=1")
VIEWER_URL_2 = (
    "https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html?dataIndex=2&fromPage=2")
REPLY_555_URL = "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=555"
REPLY_777_URL = "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=777"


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

VIEWER_1 = '<a href="javascript:doReply(\'555\')">市府答覆文</a>'
VIEWER_2 = '<a href="javascript:doReply(\'777\')">市府答覆文</a>'

REPLY_555 = ('<section class="cp"><div id="htitle">臺北市政府 函 '
             '民國115年06月02日府授警行字第1153012345號</div>'
             '<div class="cptable">主旨：有關分局搜索案，復如說明。</div></section>')
REPLY_777 = ('<section class="cp"><div id="htitle">臺北市政府 函 '
             '民國115年06月05日府授警行字第1153012500號</div>'
             '<div class="cptable">主旨：有關勤務人力配置案，復如說明。</div></section>')

BODIES = {
    page_url(1): PAGE_1,
    page_url(2): PAGE_2,
    page_url(3): PAGE_3,
    page_url(4): EMPTY_PAGE,
    VIEWER_URL_1: VIEWER_1,
    VIEWER_URL_2: VIEWER_2,
    REPLY_555_URL: REPLY_555,
    REPLY_777_URL: REPLY_777,
}


class TpeDqQaBackfillTests(unittest.TestCase):
    def adapter(self, backfill):
        source = qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TPE"]))
        adapter = TpeDqQaAdapter(
            source, session=Mock(headers={}), backfill=backfill)
        urls = []

        def respond(url, **kw):
            urls.append(url)
            body = BODIES.get(url, EMPTY_PAGE)
            return Mock(content=body.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, urls

    def test_backfill_first_fetch_walks_page_one(self):
        source, adapter, urls = self.adapter(backfill=True)
        records, cursor = adapter.fetch(source, None)
        self.assertEqual(urls, [page_url(1), VIEWER_URL_1, REPLY_555_URL])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["external_id"], "tpe-dq-qa:555")
        self.assertEqual(cursor, 2)

    def test_backfill_resume_walks_one_page(self):
        source, adapter, urls = self.adapter(backfill=True)
        records, cursor = adapter.fetch(source, 2)
        self.assertEqual(urls, [page_url(2), VIEWER_URL_2, REPLY_777_URL])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["external_id"], "tpe-dq-qa:777")
        self.assertEqual(cursor, 3)

    def test_backfill_stops_at_backfill_pages(self):
        source, adapter, urls = self.adapter(backfill=True)
        with patch.object(TpeDqQaAdapter, "BACKFILL_PAGES", 3):
            records, cursor = adapter.fetch(source, 3)
        self.assertIsNone(cursor)

    def test_backfill_empty_page_returns_no_cursor(self):
        source, adapter, urls = self.adapter(backfill=True)
        records, cursor = adapter.fetch(source, 4)
        self.assertEqual(urls, [page_url(4)])
        self.assertEqual(records, [])
        self.assertIsNone(cursor)

    def test_daily_run_walks_one_page_on_int_cursor(self):
        source, adapter, urls = self.adapter(backfill=False)
        records, cursor = adapter.fetch(source, 2)
        self.assertEqual(urls[0], page_url(2))
        self.assertNotIn(page_url(1), urls)
        self.assertEqual(cursor, 3)

    def test_invalid_cursors_raise(self):
        for backfill in (True, False):
            source, adapter, _ = self.adapter(backfill=backfill)
            for cursor in (1, 0, -1, True, "2", 2.5, 31):
                with self.subTest(backfill=backfill, cursor=cursor), \
                        self.assertRaises(ValueError):
                    adapter.fetch(source, cursor)

    def test_daily_run_unchanged(self):
        source, adapter, urls = self.adapter(backfill=False)
        records, cursor = adapter.fetch(source, None)
        self.assertEqual(urls[0], page_url(1))
        self.assertIsNone(cursor)


if __name__ == "__main__":
    unittest.main()
