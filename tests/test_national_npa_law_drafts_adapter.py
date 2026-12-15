"""Tests for the NPA 草案預告 law-draft list adapter."""
import unittest
from unittest.mock import Mock, patch

import requests

from national.adapters.npa_law_drafts import (
    LAW_DRAFT_SOURCE_ID, NpaLawDraftsAdapter, law_draft_source,
)
from national.npa_law_drafts import (
    LAW_DRAFT_LIST_URL, law_draft_list_page_url,
)


def serno(n):
    return "{:08x}-0000-4000-8000-{:012x}".format(n, n)


def list_page(sernos):
    items = "".join(
        '<li><a href="/ch/app/data/view?module=wg076&amp;id=2305&amp;'
        'serno={s}" title="草案預告第{n}號">草案預告第{n}號</a>'
        '<span>更新日期：115-12-11</span></li>'.format(s=s, n=i + 1)
        for i, s in enumerate(sernos)
    )
    return "<html><body><ul>" + items + "</ul></body></html>"


PAGE_ONE_SERNOS = [serno(i) for i in range(15)]
PAGE_TWO_SERNOS = [serno(i) for i in range(15, 17)]
ALL_SERNOS = [serno(i) for i in range(75)]


class NpaLawDraftsAdapterTests(unittest.TestCase):
    def adapter(self, pages=None, errors=None):
        source = law_draft_source()
        adapter = NpaLawDraftsAdapter(source, session=Mock(headers={}))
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
            law_draft_list_page_url(0): list_page(PAGE_ONE_SERNOS),
            law_draft_list_page_url(1): list_page(PAGE_TWO_SERNOS),
        })
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(self.requested(mock_response),
                         [law_draft_list_page_url(0),
                          law_draft_list_page_url(1)])
        self.assertEqual(len(records), 17)
        for record in records:
            self.assertEqual(record["kind"], "police_law_draft")
            self.assertTrue(
                record["external_id"].startswith("npa-law-draft:"))

    def test_short_first_page_requests_only_page_zero(self):
        adapter, mock_response, source = self.adapter(
            pages={law_draft_list_page_url(0): list_page(PAGE_ONE_SERNOS[:5])})
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(self.requested(mock_response),
                         [law_draft_list_page_url(0)])
        self.assertEqual(len(records), 5)

    def test_repeated_second_page_stops(self):
        adapter, mock_response, source = self.adapter(pages={
            law_draft_list_page_url(0): list_page(PAGE_ONE_SERNOS),
            law_draft_list_page_url(1): list_page(PAGE_ONE_SERNOS),
            law_draft_list_page_url(2): list_page(PAGE_TWO_SERNOS),
        })
        records, _ = adapter.fetch(source, None)
        self.assertEqual(self.requested(mock_response),
                         [law_draft_list_page_url(0),
                          law_draft_list_page_url(1)])
        self.assertEqual(len(records), 15)

    def test_later_page_error_keeps_first_page_records(self):
        adapter, mock_response, source = self.adapter(
            pages={law_draft_list_page_url(0): list_page(PAGE_ONE_SERNOS)},
            errors={law_draft_list_page_url(1):
                    requests.ConnectionError("boom")})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 15)
        self.assertTrue(any("could not be read" in warning
                            for warning in adapter.warnings))

    def test_empty_first_page_warns(self):
        adapter, mock_response, source = self.adapter(pages={
            law_draft_list_page_url(0):
                "<html><body><p>無資料</p></body></html>",
        })
        records, _ = adapter.fetch(source, None)
        self.assertEqual(records, [])
        self.assertIn("NPA law-draft list page listed no law drafts",
                      adapter.warnings)

    def test_page_cap_at_five_pages(self):
        adapter, mock_response, source = self.adapter(pages={
            law_draft_list_page_url(i):
                list_page(ALL_SERNOS[i * 15:(i + 1) * 15])
            for i in range(5)
        })
        records, _ = adapter.fetch(source, None)
        self.assertEqual(self.requested(mock_response),
                         [law_draft_list_page_url(i) for i in range(5)])
        self.assertEqual(len(records), 75)

    def test_cursor_rejected(self):
        source = law_draft_source()
        adapter = NpaLawDraftsAdapter(source, session=Mock(headers={}))
        with self.assertRaises(ValueError):
            adapter.fetch(source, "some-cursor")


class LawDraftSourceTests(unittest.TestCase):
    def test_returns_fresh_dict_each_call(self):
        first = law_draft_source()
        first["national_source_id"] = "MUTATED"
        first["endpoints"].append("https://evil.example")
        second = law_draft_source()
        self.assertEqual(second["national_source_id"], "N-NPA-LAW-DRAFT")
        self.assertEqual(second["endpoints"], [LAW_DRAFT_LIST_URL])

    def test_source_id_and_endpoints(self):
        source = law_draft_source()
        self.assertEqual(source["national_source_id"], LAW_DRAFT_SOURCE_ID)
        self.assertEqual(source["endpoints"], [LAW_DRAFT_LIST_URL])


if __name__ == "__main__":
    unittest.main()
