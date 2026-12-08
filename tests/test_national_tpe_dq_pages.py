import copy
import json
import unittest
from unittest.mock import Mock, patch
from urllib.parse import urlsplit

from national.adapters.tpe_dq_catalog import (
    CATALOG_SOURCE_ID, TpeDqCatalogAdapter, catalog_source, page_url)
from national.loader import normalize
from national.store import ROOT
from national.tcc_dq import POLICE_LIST_URL

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PAGE_2_URL = POLICE_LIST_URL + "&currentPage=2"
PAGE_3_URL = POLICE_LIST_URL + "&currentPage=3"

EMPTY_PAGE = "<html></html>"


def row(num, date, title, councilor, dept="警政衛生"):
    return (
        f'<li><span class="num">{num}</span><span class="date">{date}</span>'
        f'<span class="dept">{dept}</span>'
        f'<span class="dept">第14屆第6次定期大會</span>'
        f'<a href="/pdf/index/doc_viewer.html?dataIndex={num}&amp;fromPage=1" title="{title}">'
        f'<span class="taghover">{title}</span></a>'
        f'<div class="readset"><p>摘要文字</p></div>'
        f'<span class="starpage">{councilor}</span></li>'
    )


def page(*rows):
    return "<ul>" + "".join(rows) + "</ul>"


PAGE_1 = page(
    row(1, "115-10-13", "關於萬華分局搜索", "徐 立信"),
    row(2, "115-10-12", "警察勤務人力配置", "王 閔生"),
)
PAGE_2 = page(row(3, "115-10-11", "路口監視器覆蓋率", "陳 重文"))
PAGE_3 = page(
    row(3, "115-10-11", "路口監視器覆蓋率", "陳 重文"),
    row(4, "115-10-10", "分局報案受理流程", "林 世宗"),
)


def derived_source():
    return catalog_source(copy.deepcopy(SOURCES["N-COUNCIL-TPE"]))


class TpeDqCatalogPagesTests(unittest.TestCase):
    def adapter(self, pages):
        source = derived_source()
        adapter = TpeDqCatalogAdapter(source, session=Mock(headers={}))
        patcher = patch.object(
            adapter, "response",
            side_effect=lambda url, **kwargs: Mock(content=pages[url].encode("utf-8")))
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    def test_fetches_three_pages_and_dedupes(self):
        source, adapter, mock_response = self.adapter(
            {POLICE_LIST_URL: PAGE_1, PAGE_2_URL: PAGE_2, PAGE_3_URL: PAGE_3})
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 4)
        self.assertEqual(
            [r["title"] for r in records],
            ["關於萬華分局搜索", "警察勤務人力配置", "路口監視器覆蓋率", "分局報案受理流程"])
        self.assertEqual(len({r["external_id"] for r in records}), 4)
        self.assertEqual(
            [call.args[0] for call in mock_response.call_args_list],
            [POLICE_LIST_URL, PAGE_2_URL, PAGE_3_URL])
        for record in records:
            self.assertEqual(record["official_url"], POLICE_LIST_URL)
            self.assertEqual(normalize(source, record)["source_id"], CATALOG_SOURCE_ID)

    def test_stops_after_empty_page(self):
        source, adapter, mock_response = self.adapter(
            {POLICE_LIST_URL: PAGE_1, PAGE_2_URL: EMPTY_PAGE})
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(
            [call.args[0] for call in mock_response.call_args_list],
            [POLICE_LIST_URL, PAGE_2_URL])
        self.assertEqual([r["title"] for r in records], ["關於萬華分局搜索", "警察勤務人力配置"])
        self.assertEqual(adapter.warnings, [])

    def test_page_urls_stay_in_request_paths(self):
        self.assertEqual(TpeDqCatalogAdapter.MAX_PAGES, 3)
        for n in (1, 2, 3):
            self.assertIn(urlsplit(page_url(n)).path, TpeDqCatalogAdapter.REQUEST_PATHS)

    def test_page_url_rejects_bad_pages(self):
        for bad in (0, -1, True, "2", 1.5):
            with self.assertRaises(ValueError):
                page_url(bad)


if __name__ == "__main__":
    unittest.main()
