"""Tests for multi-page list reading in the N-NPA-NEWS adapter."""
import unittest
from unittest.mock import Mock, patch

import requests

from national.adapters.npa_news import NpaNewsAdapter, news_source
from national.npa_news import NEWS_LIST_URL, news_list_page_url


def list_page(tag, count):
    items = []
    for i in range(count):
        serno = f"00000000-0000-4000-8000-{tag:04d}{i:08d}"
        title = f"警政署新聞稿 {tag}-{i}"
        items.append(
            '<li><a href="/ch/app/news/view?module=news&amp;id=2139'
            f'&amp;serno={serno}" title="{title}">{title}</a>'
            "<span>更新日期：2026-12-11</span></li>")
    return "<html><body><ul>" + "".join(items) + "</ul></body></html>"


def fake_response(page_html):
    response = Mock()
    response.content = page_html.encode("utf-8")
    return response


class NpaNewsMultiPageTests(unittest.TestCase):
    def setUp(self):
        self.source = news_source()
        self.adapter = NpaNewsAdapter(self.source, session=Mock(headers={}))

    def fetch_with(self, effects):
        with patch.object(self.adapter, "response",
                          side_effect=effects) as request:
            records, cursor = self.adapter.fetch(self.source, None)
        return request, records, cursor

    def test_news_list_page_url(self):
        self.assertEqual(news_list_page_url(0), NEWS_LIST_URL)
        self.assertEqual(news_list_page_url(1),
                         NEWS_LIST_URL + "&page=1&pageSize=15")
        self.assertTrue(
            news_list_page_url(2).endswith("&page=2&pageSize=15"))
        for bad in (-1, True, 1.0, "1"):
            with self.assertRaises(ValueError):
                news_list_page_url(bad)

    def test_three_full_pages(self):
        pages = [fake_response(list_page(tag, 15)) for tag in range(4)]
        request, records, cursor = self.fetch_with(pages)
        self.assertIsNone(cursor)
        self.assertEqual(request.call_count, 3)
        self.assertEqual(
            [call.args[0] for call in request.call_args_list],
            [news_list_page_url(0), news_list_page_url(1),
             news_list_page_url(2)])
        self.assertEqual(len(records), 45)
        for response in pages[:3]:
            response.close.assert_called_once()
        self.assertEqual(self.adapter.warnings, [])

    def test_stops_on_short_page(self):
        pages = [fake_response(list_page(0, 15)),
                 fake_response(list_page(1, 4))]
        request, records, _cursor = self.fetch_with(pages)
        self.assertEqual(request.call_count, 2)
        self.assertEqual(len(records), 19)

    def test_stops_on_page_with_no_new_records(self):
        pages = [fake_response(list_page(0, 15)),
                 fake_response(list_page(0, 15))]
        request, records, _cursor = self.fetch_with(pages)
        self.assertEqual(request.call_count, 2)
        self.assertEqual(len(records), 15)

    def test_request_error_on_later_page_keeps_records(self):
        pages = [fake_response(list_page(0, 15)), requests.ConnectionError()]
        request, records, cursor = self.fetch_with(pages)
        self.assertEqual(request.call_count, 2)
        self.assertEqual(len(records), 15)
        self.assertIsNone(cursor)
        self.assertEqual(
            self.adapter.warnings,
            ["NPA news list page 1 could not be read: ConnectionError"])

    def test_short_first_page_makes_one_request(self):
        pages = [fake_response(list_page(0, 2))]
        request, records, _cursor = self.fetch_with(pages)
        request.assert_called_once()
        self.assertEqual(request.call_args.args[0], NEWS_LIST_URL)
        self.assertEqual(len(records), 2)


if __name__ == "__main__":
    unittest.main()
