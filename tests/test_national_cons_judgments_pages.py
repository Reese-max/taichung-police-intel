"""Tests for paged fetching of the cons.judicial 判決 list."""
import unittest
from unittest.mock import Mock, patch

import requests

from national.adapters.cons_judgments import (
    ConsJudgmentsAdapter, cons_judgment_source,
)
from national.cons_judgments import (
    CONS_BASE, JUDGMENT_LIST_URL, JUDGMENT_PAGE_SIZE,
    judgment_list_page_url,
)


def judgment_row(jid):
    return ('<ul class="tcont flex">'
            '<li><span>判決日期</span><div class="cont"> 2026-12-11 </div></li>'
            '<li><span>判決字號</span><div class="cont" title="x">'
            '<a target="_blank" href="/docdata.aspx?fid=38&amp;id={jid}">'
            '115年憲判字第{jid}號【某案{jid}】</a></div></li></ul>').format(jid=jid)


def list_page(rows):
    return "<html><body>" + "".join(rows) + "</body></html>"


def page_url(page):
    return (CONS_BASE + "/judcurrentNew1.aspx?fid=38&page="
            + str(page) + "&tab=1")


class JudgmentListPageUrlTests(unittest.TestCase):
    def test_page_zero_is_list_url(self):
        self.assertEqual(judgment_list_page_url(0), JUDGMENT_LIST_URL)

    def test_later_pages_use_one_based_page_param(self):
        self.assertEqual(judgment_list_page_url(1), page_url(2))
        self.assertEqual(judgment_list_page_url(2), page_url(3))

    def test_invalid_pages_rejected(self):
        for bad in (-1, True, "1"):
            with self.assertRaises(ValueError):
                judgment_list_page_url(bad)


class ConsJudgmentsPagesTests(unittest.TestCase):
    def adapter(self, responses):
        source = cons_judgment_source()
        adapter = ConsJudgmentsAdapter(source, session=Mock(headers={}))

        def respond(url, *, max_bytes, **kwargs):
            result = responses[url]
            if isinstance(result, Exception):
                raise result
            return Mock(content=result.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return adapter, mock_response, source

    @staticmethod
    def requested_urls(mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def test_page_constants(self):
        self.assertEqual(JUDGMENT_PAGE_SIZE, 20)
        self.assertEqual(ConsJudgmentsAdapter.JUDGMENT_MAX_PAGES, 3)

    def test_fetches_up_to_three_full_pages(self):
        responses = {}
        jid = 1
        for page in range(3):
            responses[judgment_list_page_url(page)] = list_page(
                [judgment_row(jid + i) for i in range(20)])
            jid += 20
        responses[page_url(4)] = list_page(
            [judgment_row(jid + i) for i in range(20)])
        adapter, mock_response, source = self.adapter(responses)
        records, cursor = adapter.fetch(source, None)
        self.assertIsNone(cursor)
        self.assertEqual(
            self.requested_urls(mock_response),
            [judgment_list_page_url(page) for page in range(3)])
        self.assertEqual(len(records), 60)
        self.assertEqual(adapter.warnings, [])

    def test_stops_on_short_page(self):
        responses = {
            judgment_list_page_url(0): list_page(
                [judgment_row(i) for i in range(1, 21)]),
            judgment_list_page_url(1): list_page(
                [judgment_row(i) for i in range(21, 26)]),
        }
        adapter, mock_response, source = self.adapter(responses)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(
            self.requested_urls(mock_response),
            [judgment_list_page_url(0), judgment_list_page_url(1)])
        self.assertEqual(len(records), 25)

    def test_stops_on_page_with_no_new_judgments(self):
        page_html = list_page([judgment_row(i) for i in range(1, 21)])
        responses = {
            judgment_list_page_url(0): page_html,
            judgment_list_page_url(1): page_html,
        }
        adapter, mock_response, source = self.adapter(responses)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(
            self.requested_urls(mock_response),
            [judgment_list_page_url(0), judgment_list_page_url(1)])
        self.assertEqual(len(records), 20)

    def test_later_page_error_warns_and_stops(self):
        responses = {
            judgment_list_page_url(0): list_page(
                [judgment_row(i) for i in range(1, 21)]),
            judgment_list_page_url(1): requests.ConnectionError(),
            judgment_list_page_url(2): list_page(
                [judgment_row(i) for i in range(21, 41)]),
        }
        adapter, mock_response, source = self.adapter(responses)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 20)
        self.assertEqual(
            adapter.warnings,
            ["cons.judicial judgment list page 2 could not be read: "
             "ConnectionError"])
        self.assertEqual(
            self.requested_urls(mock_response),
            [judgment_list_page_url(0), judgment_list_page_url(1)])

    def test_first_page_error_propagates(self):
        responses = {judgment_list_page_url(0): requests.ConnectionError()}
        adapter, _, source = self.adapter(responses)
        with self.assertRaises(requests.ConnectionError):
            adapter.fetch(source, None)

    def test_empty_later_page_stops_without_warning(self):
        responses = {
            judgment_list_page_url(0): list_page(
                [judgment_row(i) for i in range(1, 21)]),
            judgment_list_page_url(1): "<html><body></body></html>",
        }
        adapter, mock_response, source = self.adapter(responses)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 20)
        self.assertEqual(adapter.warnings, [])


if __name__ == "__main__":
    unittest.main()
