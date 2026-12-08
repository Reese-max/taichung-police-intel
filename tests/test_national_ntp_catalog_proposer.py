import copy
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

NO_COUNCILOR_INDEX = """<html><body>
<a href="/Home/BookAgenda?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02">第4屆第8次定期會</a>
</body></html>"""

NO_COUNCILOR_PAGE = """<html><body>
<a href="/Mam/BookAnnex/202108/x3.pdf">7月30日書面質詢彙編</a>
</body></html>"""


def derived_source():
    return catalog_source(copy.deepcopy(SOURCES["N-COUNCIL-NWT"]))


class CatalogSourceProposerTests(unittest.TestCase):
    def test_public_fields_gains_proposer_and_row_is_unmodified(self):
        row = SOURCES["N-COUNCIL-NWT"]
        before = copy.deepcopy(row)
        source = catalog_source(row)
        self.assertIn("proposer", source["public_fields"])
        self.assertEqual(row, before)


class NtpCatalogProposerTests(unittest.TestCase):
    def adapter(self, pages):
        source = derived_source()
        adapter = NtpCatalogAdapter(source, session=Mock(headers={}))

        def fake_response(url, **kwargs):
            return Mock(content=pages[url].encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=fake_response)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter

    def test_fetch_records_carry_councilor_as_proposer(self):
        source, adapter = self.adapter(
            {INDEX_URL: INDEX_PAGE, BOOK1_URL: BOOK1_PAGE, BOOK2_URL: BOOK2_PAGE})
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(records), 2)
        by_url = {record["official_url"]: record for record in records}
        first = by_url["https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/x1.pdf"]
        second = by_url["https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202201/x2.pdf"]
        self.assertEqual(first["proposer"], "王小明")
        self.assertEqual(second["proposer"], "李大華")
        for record in records:
            normalized = normalize(source, record)
            self.assertEqual(normalized["source_id"], CATALOG_SOURCE_ID)
            self.assertEqual(normalized["proposer"], record["proposer"])

    def test_record_without_councilor_has_no_proposer_key(self):
        source, adapter = self.adapter(
            {INDEX_URL: NO_COUNCILOR_INDEX, BOOK1_URL: NO_COUNCILOR_PAGE})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 1)
        self.assertNotIn("proposer", records[0])
        self.assertIsNone(normalize(source, records[0])["proposer"])


if __name__ == "__main__":
    unittest.main()
