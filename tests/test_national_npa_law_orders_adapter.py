"""Tests for the NPA 法規命令發布 list adapter."""
import unittest
from unittest.mock import Mock, patch

import requests

from national.adapters.npa_law_orders import (
    LAW_ORDER_SOURCE_ID, NpaLawOrdersAdapter, law_order_source,
)
from national.npa_law_orders import (
    LAW_ORDER_LIST_URL, law_order_list_page_url,
)


def serno(n):
    return "{:08x}-0000-4000-8000-{:012x}".format(n, n)


def list_page(sernos):
    items = "".join(
        '<li><a href="/ch/app/data/view?module=wg076&amp;id=2306&amp;'
        'serno={s}" title="法規命令發布第{n}號">法規命令發布第{n}號</a>'
        '<span>更新日期：115-12-11</span></li>'.format(s=s, n=i + 1)
        for i, s in enumerate(sernos)
    )
    return "<html><body><ul>" + items + "</ul></body></html>"


PAGE_ONE_SERNOS = [serno(i) for i in range(15)]
PAGE_TWO_SERNOS = [serno(i) for i in range(15, 17)]


class LawOrderListPageUrlTests(unittest.TestCase):
    def test_page_zero_is_list_url(self):
        self.assertEqual(law_order_list_page_url(0), LAW_ORDER_LIST_URL)

    def test_page_appends_paging_params(self):
        self.assertTrue(
            law_order_list_page_url(2).endswith("&page=2&pageSize=15"))

    def test_invalid_pages_raise(self):
        for bad in (-1, True, "1"):
            with self.assertRaises(ValueError):
                law_order_list_page_url(bad)


class NpaLawOrdersAdapterTests(unittest.TestCase):
    def adapter(self, pages=None, errors=None):
        source = law_order_source()
        adapter = NpaLawOrdersAdapter(source, session=Mock(headers={}))
        pages = pages or {}
        errors = errors or {}

        def respond(url, *, max_bytes, **kwargs):
            if url in errors:
                raise errors[url]
            return Mock(content=pages[url].encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return adapter, mock_response, source

    def requested(self, mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def test_fetches_pages_until_short_page(self):
        adapter, mock_response, source = self.adapter(pages={
            law_order_list_page_url(0): list_page(PAGE_ONE_SERNOS),
            law_order_list_page_url(1): list_page(PAGE_TWO_SERNOS),
        })
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(self.requested(mock_response),
                         [law_order_list_page_url(0),
                          law_order_list_page_url(1)])
        self.assertEqual(len(records), 17)
        for record in records:
            self.assertEqual(record["kind"], "police_law_order")
            self.assertTrue(
                record["external_id"].startswith("npa-law-order:"))

    def test_short_first_page_requests_only_page_zero(self):
        adapter, mock_response, source = self.adapter(
            pages={law_order_list_page_url(0): list_page(PAGE_ONE_SERNOS[:5])})
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(self.requested(mock_response),
                         [law_order_list_page_url(0)])
        self.assertEqual(len(records), 5)

    def test_repeated_second_page_stops(self):
        adapter, mock_response, source = self.adapter(pages={
            law_order_list_page_url(0): list_page(PAGE_ONE_SERNOS),
            law_order_list_page_url(1): list_page(PAGE_ONE_SERNOS),
            law_order_list_page_url(2): list_page(PAGE_TWO_SERNOS),
        })
        records, _ = adapter.fetch(source, None)
        self.assertEqual(self.requested(mock_response),
                         [law_order_list_page_url(0),
                          law_order_list_page_url(1)])
        self.assertEqual(len(records), 15)

    def test_later_page_error_keeps_first_page_records(self):
        adapter, mock_response, source = self.adapter(
            pages={law_order_list_page_url(0): list_page(PAGE_ONE_SERNOS)},
            errors={law_order_list_page_url(1):
                    requests.ConnectionError("boom")})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 15)
        self.assertTrue(any("could not be read" in warning
                            for warning in adapter.warnings))

    def test_empty_first_page_warns(self):
        adapter, mock_response, source = self.adapter(pages={
            law_order_list_page_url(0):
                "<html><body><p>無資料</p></body></html>",
        })
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertIn("NPA law-order list page listed no law orders",
                      adapter.warnings)

    def test_cursor_rejected(self):
        source = law_order_source()
        adapter = NpaLawOrdersAdapter(source, session=Mock(headers={}))
        with self.assertRaises(ValueError):
            adapter.fetch(source, "some-cursor")


class LawOrderSourceTests(unittest.TestCase):
    def test_returns_fresh_dict_each_call(self):
        first = law_order_source()
        first["national_source_id"] = "MUTATED"
        first["endpoints"].append("https://evil.example")
        second = law_order_source()
        self.assertEqual(second["national_source_id"], "N-NPA-LAW-ORDER")
        self.assertEqual(second["endpoints"], [LAW_ORDER_LIST_URL])

    def test_source_id_and_endpoints(self):
        source = law_order_source()
        self.assertEqual(source["national_source_id"], LAW_ORDER_SOURCE_ID)
        self.assertEqual(source["endpoints"], [LAW_ORDER_LIST_URL])


if __name__ == "__main__":
    unittest.main()
