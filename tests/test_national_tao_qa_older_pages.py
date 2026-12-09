"""Daily rotation over older Taoyuan meeting-list pages (pn=3..8)."""
import contextlib
import copy
import importlib.util
import io
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch

from national.adapters.tao_qa import TaoQaAdapter, older_list_url, qa_source
from national.adapters.tao_catalog import MEETING_URL
from national.store import ROOT
from national.tao_qa import list_report_pdfs

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PREFIX = "https://www.tycc.gov.tw/upload/41/"
OLDER_PAGE_PREFIX = "https://www.tycc.gov.tw/TC/meeting.aspx?pn="

FIRST_PAGE = ("<html><body>"
    '<a href="/upload/41/2026100110000000000市政總質詢第1次.pdf">市政總質詢</a>'
    '<a href="/upload/41/2026100210000000000市政總質詢第2次.pdf">市政總質詢</a>'
    "</body></html>")

FIRST_URLS = [PREFIX + "2026100210000000000市政總質詢第2次.pdf",
              PREFIX + "2026100110000000000市政總質詢第1次.pdf"]

OLDER_PAGE = ("<html><body>" + "".join(
    f'<a href="/upload/41/202411{n:02d}10000000000市政總質詢第{n}次.pdf">'
    "市政總質詢</a>" for n in range(1, 6))
    + '<a href="/upload/41/2024110610000000000'
      "第16次會議：警察局、新聞處工作報告及說明.pdf\">工作報告</a>"
    + '<a href="/upload/41/2026100110000000000市政總質詢第1次.pdf">市政總質詢</a>'
    + "</body></html>")

NO_NEW_PAGE = ("<html><body>"
    '<a href="/upload/41/2026100110000000000市政總質詢第1次.pdf">市政總質詢</a>'
    "</body></html>")

OLDER_ITEMS = sorted(
    (item for item in list_report_pdfs(OLDER_PAGE)
     if item["url"] not in set(FIRST_URLS)),
    key=lambda item: (item["uploaded_on"] or "", item["url"]), reverse=True)

TEXT = ("第37次會議：市政總質詢（115 年 9 月 30 日）\n"
        "王議員小明問：請說明交通違規取締。\n"
        "李警察局長答：本局已加強取締並調整勤務配置供參考。\n")

DAYS = [date(2026, 12, 9), date(2026, 12, 15)]


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TAO"]))


def expected_pn(day):
    pages = TaoQaAdapter.OLDER_LIST_PAGES
    return pages[day.toordinal() % len(pages)]


def expected_window(day):
    windows = -(-len(OLDER_ITEMS) // TaoQaAdapter.OLDER_PAGE_PDFS)
    index = ((day.toordinal() // len(TaoQaAdapter.OLDER_LIST_PAGES)) % windows)
    chosen = OLDER_ITEMS[index * TaoQaAdapter.OLDER_PAGE_PDFS:
                         (index + 1) * TaoQaAdapter.OLDER_PAGE_PDFS]
    return index, windows, chosen


class TaoQaOlderPagesTests(unittest.TestCase):
    def adapter(self, older_page=OLDER_PAGE, **kwargs):
        source = derived_source()
        adapter = TaoQaAdapter(source, session=Mock(headers={}), **kwargs)

        def respond(url, max_bytes=None):
            if url == MEETING_URL:
                return Mock(content=FIRST_PAGE.encode("utf-8"))
            if url.startswith(OLDER_PAGE_PREFIX):
                return Mock(content=older_page.encode("utf-8"))
            return Mock(content=b"%PDF")

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    @staticmethod
    def requested(mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def test_constants(self):
        self.assertEqual(TaoQaAdapter.OLDER_LIST_PAGES, (3, 4, 5, 6, 7, 8))
        self.assertEqual(TaoQaAdapter.OLDER_PAGE_PDFS, 4)

    def test_older_list_url(self):
        self.assertEqual(
            older_list_url(5),
            "https://www.tycc.gov.tw/TC/meeting.aspx"
            "?pn=5&mid=41&c=20&b=&s=&key=")
        for bad in (1, True, "3"):
            with self.assertRaises(ValueError):
                older_list_url(bad)

    def test_older_pages_must_be_bool(self):
        with self.assertRaises(ValueError):
            TaoQaAdapter(derived_source(), session=Mock(headers={}),
                         older_pages="yes")

    def test_daily_requests_follow_rotation(self):
        for day in DAYS:
            source, adapter, mock_response = self.adapter(
                older_pages=True, today=day)
            with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
                records, _ = adapter.fetch(source, None)
            pn = expected_pn(day)
            index, windows, chosen = expected_window(day)
            expected = ([MEETING_URL] + FIRST_URLS + [older_list_url(pn)]
                        + [item["url"] for item in chosen])
            self.assertEqual(self.requested(mock_response), expected)
            self.assertIn(
                f"TAO QA older list page pn={pn}: kept {len(chosen)} of "
                f"{len(OLDER_ITEMS)} (rotation window {index + 1} of "
                f"{windows})",
                adapter.warnings)
            self.assertTrue(any(
                record["official_url"] in {item["url"] for item in OLDER_ITEMS}
                for record in records))

    def test_first_page_url_not_requested_twice(self):
        source, adapter, mock_response = self.adapter(
            older_pages=True, today=DAYS[0])
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            adapter.fetch(source, None)
        requested = self.requested(mock_response)
        for url in FIRST_URLS:
            self.assertEqual(requested.count(url), 1)

    def test_default_and_backfill_skip_older_pages(self):
        for kwargs in ({}, {"backfill": True, "older_pages": True}):
            source, adapter, mock_response = self.adapter(**kwargs)
            with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
                adapter.fetch(source, None)
            self.assertFalse(any(
                "pn=" in url for url in self.requested(mock_response)))

    def test_older_page_without_new_pdfs(self):
        day = DAYS[0]
        source, adapter, mock_response = self.adapter(
            older_page=NO_NEW_PAGE, older_pages=True, today=day)
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            adapter.fetch(source, None)
        pages = TaoQaAdapter.OLDER_LIST_PAGES
        pn = expected_pn(day)
        next_pn = pages[(day.toordinal() + 1) % len(pages)]
        requested = self.requested(mock_response)
        self.assertIn(older_list_url(pn), requested)
        self.assertIn(older_list_url(next_pn), requested)
        self.assertEqual(requested[-1], older_list_url(next_pn))
        for wanted in (pn, next_pn):
            self.assertIn(
                f"TAO QA older list page pn={wanted} "
                "listed no new police PDFs",
                adapter.warnings)


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_tao_qa_older", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncTaoQaOlderPagesTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"tao_qa": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-COUNCIL-TAO-QA": "tao_qa"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-TAO-QA", "status": "OK",
                    "exit_code": 0, "warnings": []}), \
                patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": "xisx-pc"}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor

    def test_daily_sync_passes_older_pages(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TAO-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(constructor.call_args.kwargs.get("older_pages"), True)

    def test_backfill_sync_omits_older_pages(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TAO-QA", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertNotIn("older_pages", constructor.call_args.kwargs)


if __name__ == "__main__":
    unittest.main()
