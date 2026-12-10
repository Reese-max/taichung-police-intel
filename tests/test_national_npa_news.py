"""Tests for parsing the NPA press release list page into records."""
import pathlib
import unittest

from national.npa_news import (
    NEWS_LIST_URL,
    TITLE_MAX,
    list_news_items,
    news_record,
    news_serno,
    news_url,
)


SERNO_A = "0a1b2c3d-1111-2222-3333-444455556666"
LIST_PAGE = (
    '<a href="/ch/app/news/view?module=news&amp;id=2139&amp;serno='
    '0a1b2c3d-1111-2222-3333-444455556666" '
    'title="斷絕海外求職陷阱！刑事局跨國合作瓦解人口販運集團">斷絕海外…</a>'
    "<span>更新日期：115-12-09</span>"
    '<a href="/ch/app/news/view?module=news&amp;id=2139&amp;serno='
    '0A1B2C3D-1111-2222-3333-777788889999" '
    'title="刑事局科技大樓換裝，化身北市東區「識詐新地標」">x</a>'
    "<span>更新日期：2026-12-04</span>"
    '<a href="/ch/app/news/view?module=news&amp;id=2139&amp;serno='
    '0a1b2c3d-1111-2222-3333-444455556666" title="dup">dup</a>'
    '<a href="/ch/app/news/view?module=news&amp;id=9999&amp;serno='
    '0a1b2c3d-1111-2222-3333-aaaaaaaaaaaa">wrong id</a>'
    '<a href="https://evil.example/ch/app/news/view?module=news&amp;id=2139'
    '&amp;serno=0a1b2c3d-1111-2222-3333-bbbbbbbbbbbb">evil</a>'
    "<a href='/ch/app/news/view?module=news&amp;id=2139&amp;serno="
    "0a1b2c3d-1111-2222-3333-cccccccccccc'><b>標題 &amp; 測試</b></a>"
    '<a href="/ch/app/news/view?module=news&amp;id=2139&amp;serno='
    '0a1b2c3d-1111-2222-3333-dddddddddddd" title="壞日期">壞日期</a>'
    "<span>更新日期：115-13-01</span>"
)


class ListNewsItemsTest(unittest.TestCase):
    def test_fixture_items(self):
        items = list_news_items(LIST_PAGE)
        self.assertEqual(len(items), 4)
        a, b, f, g = items
        self.assertEqual(a["serno"], SERNO_A)
        self.assertEqual(
            a["title"], "斷絕海外求職陷阱！刑事局跨國合作瓦解人口販運集團"
        )
        self.assertEqual(a["published"], "2026-12-09")
        self.assertEqual(
            a["url"],
            "https://www.npa.gov.tw/ch/app/news/view?module=news&id=2139"
            "&serno=" + SERNO_A,
        )
        self.assertEqual(
            b["serno"], "0a1b2c3d-1111-2222-3333-777788889999"
        )
        self.assertEqual(b["published"], "2026-12-04")
        self.assertEqual(
            f["serno"], "0a1b2c3d-1111-2222-3333-cccccccccccc"
        )
        self.assertEqual(f["title"], "標題 & 測試")
        self.assertIsNone(f["published"])
        self.assertEqual(
            g["serno"], "0a1b2c3d-1111-2222-3333-dddddddddddd"
        )
        self.assertIsNone(g["published"])

    def test_non_string_raises(self):
        with self.assertRaises(ValueError):
            list_news_items(None)

    def test_page_without_links(self):
        self.assertEqual(list_news_items("<p>沒有連結</p>"), [])


class NewsSernoTest(unittest.TestCase):
    def test_official_view_url(self):
        self.assertEqual(
            news_serno(news_url("0A1B2C3D-1111-2222-3333-444455556666")),
            SERNO_A,
        )

    def test_rejects_non_official_urls(self):
        base = "/ch/app/news/view?module=news&id=2139&serno=" + SERNO_A
        self.assertIsNone(news_serno("http://www.npa.gov.tw" + base))
        self.assertIsNone(
            news_serno("https://www.npa.gov.tw:8443" + base)
        )
        self.assertIsNone(
            news_serno(
                "https://www.npa.gov.tw/ch/app/news/list?module=news"
                "&id=2139&serno=" + SERNO_A
            )
        )
        self.assertIsNone(
            news_serno(
                "https://www.npa.gov.tw/ch/app/news/view?module=wg057"
                "&id=2139&serno=" + SERNO_A
            )
        )
        self.assertIsNone(
            news_serno(
                "https://www.npa.gov.tw/ch/app/news/view?module=news"
                "&id=2139&serno=not-a-uuid"
            )
        )
        self.assertIsNone(
            news_serno(
                "https://www.npa.gov.tw" + base + "&serno=" + SERNO_A
            )
        )
        self.assertIsNone(news_serno(None))

    def test_lone_surrogate_query_never_raises(self):
        self.assertIsNone(
            news_serno(
                "https://www.npa.gov.tw/ch/app/news/view?module=news"
                "&id=2139&serno=\ud800&bad=%\ud800"
            )
        )


class NewsRecordTest(unittest.TestCase):
    def test_record_shape(self):
        items = list_news_items(LIST_PAGE)
        self.assertEqual(
            news_record(items[0]),
            {
                "kind": "police_press_release",
                "external_id": "npa-news:" + SERNO_A,
                "title": "斷絕海外求職陷阱！刑事局跨國合作瓦解人口販運集團",
                "case_number": "警政署新聞發布",
                "event_date": "2026-12-09",
                "official_url": "https://www.npa.gov.tw/ch/app/news/view"
                "?module=news&id=2139&serno=" + SERNO_A,
            },
        )

    def test_foreign_url_returns_none(self):
        self.assertIsNone(
            news_record(
                {
                    "title": "標題",
                    "published": None,
                    "url": "https://evil.example/x",
                }
            )
        )

    def test_invalid_items_raise(self):
        with self.assertRaises(ValueError):
            news_record(None)
        with self.assertRaises(ValueError):
            news_record(
                {"title": "   ", "published": None, "url": news_url(SERNO_A)}
            )
        with self.assertRaises(ValueError):
            news_record(
                {
                    "title": "標題",
                    "published": 20261209,
                    "url": news_url(SERNO_A),
                }
            )

    def test_title_truncated_at_max(self):
        record = news_record(
            {
                "title": "題" * 200,
                "published": None,
                "url": news_url(SERNO_A),
            }
        )
        self.assertEqual(len(record["title"]), TITLE_MAX)

    def test_no_network_imports(self):
        self.assertEqual(
            NEWS_LIST_URL,
            "https://www.npa.gov.tw/ch/app/news/list?module=news&id=2139",
        )
        source = (
            pathlib.Path(__file__).resolve().parent.parent
            / "national"
            / "npa_news.py"
        ).read_text(encoding="utf-8")
        for forbidden in ("import requests", "urllib.request", "http.client"):
            self.assertNotIn(forbidden, source)


if __name__ == "__main__":
    unittest.main()
