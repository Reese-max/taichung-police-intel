import copy
import importlib.util
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.ntp_catalog import (
    CATALOG_SOURCE_ID, INDEX_URL, NtpCatalogAdapter, catalog_source)
from national.loader import normalize
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

BOOK1_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAnnex"
             "?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02")
BOOK2_URL = ("https://ntpbook.ntp.gov.tw/Home/BookAnnex"
             "?cBookMdslID=01afc4aa-1960-4ac7-976f-383fa0d59e1d")

INDEX_PAGE = """<html><body>
<a href="/Home/BookAgenda?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02">第4屆第8次定期會</a>
<a href="/Home/BookAgenda?cBookMdslID=01afc4aa-1960-4ac7-976f-383fa0d59e1d">第3屆第2次定期會</a>
</body></html>"""

BOOK1_PAGE = """<html><body>
<a href="/Mam/BookAnnex/202610/a.pdf">市政總質詢順序表</a>
<a href="/Mam/BookAnnex/202108/x1.pdf">7月30日王議員小明個人書面質詢及答復</a>
</body></html>"""

BOOK2_PAGE = """<html><body>
<a href="/Mam/BookAnnex/202108/x1.pdf">7月30日王議員小明個人書面質詢及答復</a>
<a href="/Mam/BookAnnex/202201/x2.pdf">12月20日李議員大華書面質詢</a>
</body></html>"""

EMPTY_INDEX = "<html><body><a href=\"/Home/Home/Other\">無議事錄</a></body></html>"


def derived_source():
    return catalog_source(copy.deepcopy(SOURCES["N-COUNCIL-NWT"]))


class CatalogSourceTests(unittest.TestCase):
    def test_derives_registry_row(self):
        row = SOURCES["N-COUNCIL-NWT"]
        before = copy.deepcopy(row)
        source = catalog_source(row)
        self.assertEqual(source["national_source_id"], CATALOG_SOURCE_ID)
        self.assertEqual(source["endpoints"],
                         ["https://ntpbook.ntp.gov.tw/Home/Home/IndexByMJ"])
        self.assertEqual(source["allowed_hosts"], ["https://ntpbook.ntp.gov.tw"])
        self.assertEqual(source["robots"]["url"], "https://ntpbook.ntp.gov.tw/robots.txt")
        self.assertEqual(source["robots"]["status"], "NO_ROBOTS_RESOURCE")
        self.assertEqual(source["scope"], {"jurisdiction": "新北市", "refresh_days": 1})
        self.assertEqual(source["runner"], "xisx-pc")
        self.assertEqual(row, before)

    def test_rejects_other_rows(self):
        with self.assertRaises(ValueError):
            catalog_source(SOURCES["N-COUNCIL-TXG"])
        with self.assertRaises(ValueError):
            catalog_source(None)


class NtpCatalogAdapterTests(unittest.TestCase):
    def adapter(self, index=INDEX_PAGE):
        source = derived_source()
        adapter = NtpCatalogAdapter(source, session=Mock(headers={}))
        pages = {INDEX_URL: index, BOOK1_URL: BOOK1_PAGE, BOOK2_URL: BOOK2_PAGE}
        responses = []

        def fake_response(url, **kwargs):
            response = Mock(content=pages[url].encode("utf-8"))
            responses.append(response)
            return response

        patcher = patch.object(adapter, "response", side_effect=fake_response)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response, responses

    def test_fetch_emits_catalog_records(self):
        source, adapter, mock_response, responses = self.adapter()
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 2)
        first, second = records
        self.assertEqual(first["kind"], "council_written_interpellation")
        self.assertEqual(first["event_date"], "2021-07-30")
        self.assertEqual(first["case_number"], "議員個人書面質詢及答復")
        self.assertEqual(first["official_url"],
                         "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/x1.pdf")
        self.assertEqual(second["event_date"], "2021-12-20")
        self.assertEqual(second["case_number"], "議員個人書面質詢")
        for record in records:
            self.assertEqual(normalize(source, record)["source_id"], CATALOG_SOURCE_ID)
        self.assertEqual(mock_response.call_count, 3)
        self.assertEqual([call.args[0] for call in mock_response.call_args_list],
                         [INDEX_URL, BOOK1_URL, BOOK2_URL])
        for response in responses:
            response.close.assert_called_once_with()

    def test_empty_index_warns_and_returns_no_records(self):
        source, adapter, mock_response, _ = self.adapter(index=EMPTY_INDEX)
        records, cursor = adapter.fetch(source, None)
        self.assertEqual((records, cursor), ([], None))
        self.assertTrue(adapter.warnings)
        mock_response.assert_called_once()

    def test_book_cap_warns_and_limits_fetches(self):
        source, adapter, mock_response, _ = self.adapter()
        adapter.MAX_BOOKS = 1
        records, cursor = adapter.fetch(source, None)
        self.assertEqual(mock_response.call_count, 2)
        self.assertTrue(any("cap" in warning for warning in adapter.warnings))

    def test_resume_cursor_is_rejected(self):
        source, adapter, _, _ = self.adapter()
        with self.assertRaises(ValueError):
            adapter.fetch(source, "2026-01-01")

    def test_cli_wires_ntp_cat_adapter(self):
        spec = importlib.util.spec_from_file_location("ntp_cat_sync", ROOT / "scripts/national-sync.py")
        cli = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cli)
        self.assertEqual(cli.SOURCE_ADAPTERS["N-COUNCIL-NWT-CAT"], "ntp_cat")
        self.assertEqual(cli.ADAPTERS["ntp_cat"].__name__, "NtpCatalogAdapter")


if __name__ == "__main__":
    unittest.main()
