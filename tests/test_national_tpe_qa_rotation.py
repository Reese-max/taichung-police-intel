"""Tests for the rotating older list page in daily Taipei QA syncs."""
import contextlib
import copy
import importlib.util
import io
import json
import unittest
from datetime import date, datetime
from unittest.mock import Mock, patch

from national.adapters.tpe_dq_catalog import page_url
from national.adapters.tpe_dq_qa import TpeDqQaAdapter, qa_source
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
REGISTRY = json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))
TPE = next(s for s in REGISTRY["sources"]
           if s["national_source_id"] == "N-COUNCIL-TPE")

EMPTY_PAGE = "<html></html>"
ROTATION_DAY_0 = date.fromordinal(117 * 6000)  # ordinal % 117 == 0 -> page 4
ROTATION_DAY_1 = date.fromordinal(117 * 6000 + 1)  # ordinal % 117 == 1 -> page 5

VIEWER_URL_1 = (
    "https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html?dataIndex=1&fromPage=1")
VIEWER_URL_40 = (
    "https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html?dataIndex=40&fromPage=4")
VIEWER_URL_50 = (
    "https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html?dataIndex=50&fromPage=5")
REPLY_555_URL = "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=555"
REPLY_888_URL = "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=888"
REPLY_999_URL = "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=999"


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
PAGE_5 = page(row(5, "115-09-19", "巡邏箱電子化", "張 婷婷", 50, 5))

VIEWER_1 = '<a href="javascript:doReply(\'555\')">市府答覆文</a>'
VIEWER_40 = '<a href="javascript:doReply(\'888\')">市府答覆文</a>'
VIEWER_50 = '<a href="javascript:doReply(\'999\')">市府答覆文</a>'

REPLY_555 = ('<section class="cp"><div id="htitle">臺北市政府 函 '
             '民國115年06月02日府授警行字第1153012345號</div>'
             '<div class="cptable">主旨：有關分局搜索案，復如說明。</div></section>')
REPLY_888 = ('<section class="cp"><div id="htitle">臺北市政府 函 '
             '民國115年05月20日府授警行字第1153011999號</div>'
             '<div class="cptable">主旨：有關受理報案流程案，復如說明。</div></section>')
REPLY_999 = ('<section class="cp"><div id="htitle">臺北市政府 函 '
             '民國115年05月21日府授警行字第1153012001號</div>'
             '<div class="cptable">主旨：有關巡邏箱電子化案，復如說明。</div></section>')

BODIES = {
    page_url(1): PAGE_1,
    page_url(2): PAGE_2,
    page_url(3): PAGE_3,
    page_url(4): PAGE_4,
    page_url(5): PAGE_5,
    VIEWER_URL_1: VIEWER_1,
    VIEWER_URL_40: VIEWER_40,
    VIEWER_URL_50: VIEWER_50,
    REPLY_555_URL: REPLY_555,
    REPLY_888_URL: REPLY_888,
    REPLY_999_URL: REPLY_999,
}


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_tpe_qa_rotation", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class TpeDqQaRotationTests(unittest.TestCase):
    def adapter(self, today=None, backfill=False, bodies=None):
        source = qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TPE"]))
        adapter = TpeDqQaAdapter(
            source, session=Mock(headers={}), backfill=backfill, today=today)
        adapter.RECENT_PAGES_PER_RUN = 0
        urls = []
        mapping = BODIES if bodies is None else bodies

        def respond(url, **kw):
            urls.append(url)
            body = mapping.get(url, EMPTY_PAGE)
            return Mock(content=body.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, urls

    def test_rotation_walks_page_four(self):
        source, adapter, urls = self.adapter(today=ROTATION_DAY_0)
        records, cursor = adapter.fetch(source, None)
        self.assertIn(page_url(4), urls)
        self.assertNotIn(page_url(5), urls)
        ids = [record["external_id"] for record in records]
        self.assertIn("tpe-dq-qa:555", ids)
        self.assertIn("tpe-dq-qa:888", ids)
        self.assertIsNone(cursor)
        self.assertTrue(any(
            warning.startswith("TPE QA rotation page 4")
            for warning in adapter.warnings))

    def test_rotation_walks_page_five(self):
        source, adapter, urls = self.adapter(today=ROTATION_DAY_1)
        records, cursor = adapter.fetch(source, None)
        self.assertIn(page_url(5), urls)
        self.assertNotIn(page_url(4), urls)
        ids = [record["external_id"] for record in records]
        self.assertIn("tpe-dq-qa:999", ids)
        self.assertIsNone(cursor)

    def test_no_rotation_without_today(self):
        source, adapter, urls = self.adapter(today=None)
        records, cursor = adapter.fetch(source, None)
        self.assertNotIn(page_url(4), urls)
        self.assertNotIn(page_url(5), urls)
        self.assertEqual(
            [record["external_id"] for record in records], ["tpe-dq-qa:555"])
        self.assertIsNone(cursor)

    def test_empty_rotation_page_is_not_an_error(self):
        bodies = {**BODIES, page_url(4): EMPTY_PAGE}
        source, adapter, urls = self.adapter(
            today=ROTATION_DAY_0, bodies=bodies)
        records, cursor = adapter.fetch(source, None)
        self.assertEqual(
            [record["external_id"] for record in records], ["tpe-dq-qa:555"])
        self.assertIsNone(cursor)

    def test_backfill_ignores_rotation(self):
        source, adapter, urls = self.adapter(
            today=ROTATION_DAY_0, backfill=True)
        records, cursor = adapter.fetch(source, None)
        self.assertEqual(urls, [page_url(1), VIEWER_URL_1, REPLY_555_URL])
        self.assertEqual(cursor, 2)

    def test_today_must_be_a_date(self):
        source = qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TPE"]))
        for today in ("2026-12-09", datetime(2026, 12, 9)):
            with self.subTest(today=today), self.assertRaises(ValueError):
                TpeDqQaAdapter(
                    source, session=Mock(headers={}), today=today)


class NationalSyncTpeQaRotationTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"tpe_qa": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-COUNCIL-TPE-QA": "tpe_qa"}), \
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

    def test_daily_run_passes_today(self):
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TPE-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        kwargs = constructor.call_args.kwargs
        self.assertIs(kwargs["backfill"], False)
        self.assertIs(type(kwargs["today"]), date)
        load_call.assert_called_once()

    def test_backfill_run_passes_no_today(self):
        code, constructor, load_call = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TPE-QA", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertEqual(constructor.call_args.kwargs, {"backfill": True})
        load_call.assert_called_once()


if __name__ == "__main__":
    unittest.main()
