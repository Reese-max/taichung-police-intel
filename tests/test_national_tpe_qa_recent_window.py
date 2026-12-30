"""Tests for the daily recent-window walk (pages 4-63) in Taipei QA syncs."""
import copy
import json
import unittest
from datetime import date, timedelta
from unittest.mock import Mock, patch

from intel_v2 import http_fetch
from national.adapters.tpe_dq_catalog import page_url
from national.adapters.tpe_dq_qa import TpeDqQaAdapter, qa_source
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

EMPTY_PAGE = "<html></html>"
WINDOW_DAY_0 = date(2026, 12, 30)  # ordinal % 10 == 0 -> pages 4-9, rotation 76
ROTATION_IN_WINDOW = date.fromordinal(117 * 6000)  # rotation page 4 in 4-9
REREAD_DAY = date.fromordinal(700002)  # ordinal % 7 == 2 -> window 16-21

REPLY_PREFIX = "https://gaz.tcc.gov.tw/pdf/docReply.html?rid="
VIEWER_URL_1 = (
    "https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html?dataIndex=1&fromPage=1")
VIEWER_URL_40 = (
    "https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html?dataIndex=40&fromPage=4")
VIEWER_URL_50 = (
    "https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html?dataIndex=50&fromPage=5")
VIEWER_URL_160 = (
    "https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html"
    "?dataIndex=160&fromPage=16")
REPLY_555_URL = REPLY_PREFIX + "555"
REPLY_999_URL = REPLY_PREFIX + "999"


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


def reply_url(rid):
    return REPLY_PREFIX + str(rid)


def viewer_html(rid):
    return "<a href=\"javascript:doReply('" + str(rid) + "')\">市府答覆文</a>"


def police_reply(doc_date, doc_number):
    return ('<section class="cp"><div id="htitle">臺北市政府 函 '
            + doc_date + doc_number + '</div>'
            '<div class="cptable">主旨：有關警察案件，復如說明。</div></section>')


PAGE_1 = page(row(1, "115-10-13", "關於萬華分局搜索", "徐 立信", 1, 1))
PAGE_2 = page(row(2, "115-10-12", "警察勤務人力配置", "王 閔生", 2, 2))
PAGE_3 = page(row(3, "115-10-11", "路口監視器覆蓋率", "陳 重文", 3, 3))
PAGE_4 = page(row(4, "114-09-01", "捷運警察隊配置", "李 安安", 40, 4))
PAGE_5 = page(row(5, "114-06-10", "分局警勤區規劃", "張 婷婷", 50, 5))

REPLY_555 = police_reply("民國115年06月02日", "府授警行字第1153012345號")
REPLY_999 = police_reply("民國114年06月20日", "府授警行字第1143011999號")
REPLY_9 = police_reply("民國114年05月10日", "府授警行字第1143010009號")
REPLY_777_OTHER_BUREAU = (
    '<section class="cp"><div id="htitle">臺北市政府 函 '
    '民國114年07月01日府授衛食藥1140159606號</div>'
    '<div class="cptable">說明：一、本府衛生局辦理抽驗。</div></section>')

BODIES = {
    page_url(1): PAGE_1,
    page_url(2): PAGE_2,
    page_url(3): PAGE_3,
    page_url(4): PAGE_4,
    page_url(5): PAGE_5,
    VIEWER_URL_1: viewer_html(555),
    VIEWER_URL_40: EMPTY_PAGE,
    VIEWER_URL_50: viewer_html(999),
    REPLY_555_URL: REPLY_555,
    REPLY_999_URL: REPLY_999,
}


class TpeDqQaRecentWindowTests(unittest.TestCase):
    def adapter(self, today=None, failures=None, bodies=None,
                backfill=False, stored_ids=None):
        source = qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TPE"]))
        adapter = TpeDqQaAdapter(
            source, session=Mock(headers={}), backfill=backfill,
            today=today, stored_ids=stored_ids)
        urls = []
        failing = failures or {}
        mapping = BODIES if bodies is None else bodies

        def respond(url, **kw):
            urls.append(url)
            if url in failing:
                raise failing[url]
            body = mapping.get(url, EMPTY_PAGE)
            return Mock(content=body.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, urls

    def test_constants(self):
        self.assertEqual(TpeDqQaAdapter.RECENT_LAST_PAGE, 63)
        self.assertEqual(TpeDqQaAdapter.RECENT_PAGES_PER_RUN, 6)

    def test_recent_pages_windows(self):
        _, adapter, _ = self.adapter(today=date(2026, 12, 30))
        self.assertEqual(adapter._recent_pages(), [4, 5, 6, 7, 8, 9])
        _, adapter, _ = self.adapter(today=date(2026, 12, 31))
        self.assertEqual(adapter._recent_pages(), [10, 11, 12, 13, 14, 15])

    def test_ten_consecutive_days_cover_pages_4_to_63_once(self):
        for base in (date(2026, 12, 30), date(2027, 2, 4),
                     date.fromordinal(700003)):
            seen = []
            for offset in range(10):
                _, adapter, _ = self.adapter(
                    today=base + timedelta(days=offset))
                seen += adapter._recent_pages()
            self.assertEqual(len(seen), 60)
            self.assertEqual(sorted(seen), list(range(4, 64)))

    def test_daily_fetch_walks_window_and_rotation_page(self):
        source, adapter, urls = self.adapter(today=WINDOW_DAY_0)
        records, cursor = adapter.fetch(source, None)
        for number in range(1, 10):
            self.assertIn(page_url(number), urls)
        self.assertIn(page_url(76), urls)
        by_id = {record["external_id"]: record for record in records}
        self.assertIn("tpe-dq-qa:999", by_id)
        self.assertEqual(by_id["tpe-dq-qa:999"]["event_date"], "2025-06-10")
        self.assertIsNone(cursor)

    def test_other_bureau_reply_on_recent_page_produces_no_record(self):
        bodies = dict(BODIES)
        bodies[VIEWER_URL_50] = viewer_html(777)
        bodies[reply_url(777)] = REPLY_777_OTHER_BUREAU
        source, adapter, urls = self.adapter(
            today=WINDOW_DAY_0, bodies=bodies)
        records, _ = adapter.fetch(source, None)
        self.assertIn(reply_url(777), urls)
        self.assertNotIn(
            "tpe-dq-qa:777",
            [record["external_id"] for record in records])

    def test_same_id_on_page_one_and_recent_page_returned_once(self):
        bodies = dict(BODIES)
        bodies[VIEWER_URL_50] = viewer_html(555)
        source, adapter, _ = self.adapter(
            today=WINDOW_DAY_0, bodies=bodies)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(
            [record["external_id"] for record in records].count(
                "tpe-dq-qa:555"), 1)

    def test_same_id_on_two_recent_pages_returned_once(self):
        bodies = dict(BODIES)
        bodies[VIEWER_URL_40] = viewer_html(555)
        bodies[VIEWER_URL_50] = viewer_html(555)
        source, adapter, _ = self.adapter(
            today=WINDOW_DAY_0, bodies=bodies)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(
            [record["external_id"] for record in records].count(
                "tpe-dq-qa:555"), 1)

    def test_rotation_page_inside_window_is_not_fetched_twice(self):
        source, adapter, urls = self.adapter(today=ROTATION_IN_WINDOW)
        adapter.fetch(source, None)
        self.assertEqual(urls.count(page_url(4)), 1)
        for number in range(5, 10):
            self.assertIn(page_url(number), urls)

    def test_failed_recent_page_continues_to_next(self):
        source, adapter, urls = self.adapter(
            today=WINDOW_DAY_0,
            failures={page_url(5): TimeoutError("timed out")})
        adapter.fetch(source, None)
        for number in (6, 7, 8, 9):
            self.assertIn(page_url(number), urls)
        self.assertIn("TPE QA recent page 5 fetch failed",
                      adapter.warnings)

    def test_two_consecutive_failures_stop_the_walk(self):
        source, adapter, urls = self.adapter(
            today=WINDOW_DAY_0,
            failures={page_url(5): TimeoutError("timed out"),
                      page_url(6): RuntimeError("boom")})
        records, _ = adapter.fetch(source, None)
        for number in (7, 8, 9):
            self.assertNotIn(page_url(number), urls)
        self.assertIn("tpe-dq-qa:555",
                      [record["external_id"] for record in records])

    def test_robots_disallowed_on_recent_page_propagates(self):
        source, adapter, _ = self.adapter(
            today=WINDOW_DAY_0,
            failures={page_url(5): http_fetch.RobotsDisallowed("blocked")})
        with self.assertRaises(http_fetch.RobotsDisallowed):
            adapter.fetch(source, None)

    def test_summary_warning_format(self):
        source, adapter, _ = self.adapter(today=WINDOW_DAY_0)
        adapter.fetch(source, None)
        summary = [warning for warning in adapter.warnings
                   if warning.startswith("TPE QA recent pages")]
        self.assertEqual(summary, [
            "TPE QA recent pages 4-9 of 4-63: 6 read, 1 police replies, "
            "rows dated 2025-06-10 to 2025-09-01"])

    def test_summary_warning_unknown_dates(self):
        bodies = dict(BODIES)
        bodies[page_url(4)] = EMPTY_PAGE
        bodies[page_url(5)] = EMPTY_PAGE
        source, adapter, _ = self.adapter(
            today=WINDOW_DAY_0, bodies=bodies)
        adapter.fetch(source, None)
        summary = [warning for warning in adapter.warnings
                   if warning.startswith("TPE QA recent pages")]
        self.assertEqual(summary, [
            "TPE QA recent pages 4-9 of 4-63: 6 read, 0 police replies, "
            "rows dated unknown"])

    def test_no_recent_walk_without_today(self):
        source, adapter, urls = self.adapter(today=None)
        adapter.fetch(source, None)
        for number in range(4, 64):
            self.assertNotIn(page_url(number), urls)
        self.assertFalse(any(warning.startswith("TPE QA recent pages")
                             for warning in adapter.warnings))

    def test_no_recent_walk_in_backfill(self):
        source, adapter, urls = self.adapter(
            today=WINDOW_DAY_0, backfill=True)
        adapter.fetch(source, None)
        self.assertEqual(
            urls, [page_url(1), VIEWER_URL_1, REPLY_555_URL])
        self.assertFalse(any(warning.startswith("TPE QA recent pages")
                             for warning in adapter.warnings))

    def test_stored_id_read_on_recent_page_is_not_requested_twice(self):
        bodies = dict(BODIES)
        bodies[page_url(16)] = page(
            row(16, "114-05-01", "派出所值台", "陳 重文", 160, 16))
        bodies[VIEWER_URL_160] = viewer_html(9)
        bodies[reply_url(9)] = REPLY_9
        source, adapter, urls = self.adapter(
            today=REREAD_DAY, bodies=bodies, stored_ids=["tpe-dq-qa:9"])
        records, _ = adapter.fetch(source, None)
        self.assertIn(page_url(16), urls)
        self.assertIn("tpe-dq-qa:9",
                      [record["external_id"] for record in records])
        self.assertEqual(urls.count(reply_url(9)), 1)


if __name__ == "__main__":
    unittest.main()
