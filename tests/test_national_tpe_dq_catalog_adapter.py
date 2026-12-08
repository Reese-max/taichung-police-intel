import copy
import importlib.util
import json
import unittest
from unittest.mock import Mock, patch
from urllib.parse import urlsplit

from national.adapters.tpe_dq_catalog import (
    CATALOG_SOURCE_ID, TpeDqCatalogAdapter, catalog_source)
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

EMPTY_PAGE = "<html></html>"


def derived_source():
    return catalog_source(copy.deepcopy(SOURCES["N-COUNCIL-TPE"]))


class CatalogSourceTests(unittest.TestCase):
    def test_derives_registry_row(self):
        row = SOURCES["N-COUNCIL-TPE"]
        before = copy.deepcopy(row)
        source = catalog_source(row)
        self.assertEqual(source["national_source_id"], CATALOG_SOURCE_ID)
        self.assertEqual(source["endpoints"], [POLICE_LIST_URL])
        self.assertEqual(source["allowed_hosts"], ["https://gaz.tcc.gov.tw"])
        self.assertEqual(source["robots"]["url"], "https://gaz.tcc.gov.tw/robots.txt")
        self.assertEqual(source["robots"]["status"], "NO_ROBOTS_RESOURCE")
        self.assertEqual(source["scope"], {"jurisdiction": "臺北市", "refresh_days": 1})
        self.assertIn("proposer", source["public_fields"])
        self.assertEqual(source["runner"], "xisx-pc")
        self.assertEqual(row, before)

    def test_rejects_other_rows(self):
        with self.assertRaises(ValueError):
            catalog_source(SOURCES["N-COUNCIL-NWT"])
        with self.assertRaises(ValueError):
            catalog_source(None)


class TpeDqCatalogAdapterTests(unittest.TestCase):
    def adapter(self, page=PAGE):
        source = derived_source()
        adapter = TpeDqCatalogAdapter(source, session=Mock(headers={}))
        response = Mock(content=page.encode("utf-8"))
        patcher = patch.object(adapter, "response", side_effect=lambda url, **kwargs: response)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response, response

    def test_fetch_emits_catalog_records(self):
        source, adapter, mock_response, response = self.adapter()
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 2)
        first = records[0]
        self.assertEqual(first["kind"], "council_written_interpellation")
        self.assertEqual(first["event_date"], "2026-10-13")
        self.assertEqual(first["proposer"], "徐立信")
        self.assertEqual(first["official_url"], POLICE_LIST_URL)
        for record in records:
            self.assertEqual(normalize(source, record)["source_id"], CATALOG_SOURCE_ID)
        self.assertEqual(mock_response.call_count, 9)
        self.assertEqual(mock_response.call_args_list[0].args[0], POLICE_LIST_URL)
        self.assertEqual(response.close.call_count, 9)

    def test_request_paths_cover_list_url(self):
        self.assertIn(urlsplit(POLICE_LIST_URL).path, TpeDqCatalogAdapter.REQUEST_PATHS)

    def test_empty_page_warns_and_returns_no_records(self):
        source, adapter, mock_response, _ = self.adapter(page=EMPTY_PAGE)
        records, cursor = adapter.fetch(source, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertTrue(adapter.warnings)
        mock_response.assert_called_once()

    def test_resume_cursor_is_rejected(self):
        source, adapter, _, _ = self.adapter()
        with self.assertRaises(ValueError):
            adapter.fetch(source, "x")

    def test_cli_wires_tpe_dq_adapter(self):
        spec = importlib.util.spec_from_file_location("tpe_dq_sync", ROOT / "scripts/national-sync.py")
        cli = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cli)
        self.assertEqual(cli.SOURCE_ADAPTERS["N-COUNCIL-TPE-DQ"], "tpe_dq")
        self.assertEqual(cli.ADAPTERS["tpe_dq"].__name__, "TpeDqCatalogAdapter")


if __name__ == "__main__":
    unittest.main()
