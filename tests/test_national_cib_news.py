"""Tests for parsing the CIB 破案快訊 list page into records."""
import pathlib
import unittest

from national.cib_news import (
    CASE_NEWS_LIST_URL,
    TITLE_MAX,
    case_news_record,
    case_news_serno,
    case_news_url,
    list_case_news_items,
)


SERNO_A = "fb1f7f6c-15b0-440e-b58b-c1d4ae6d42e6"
SERNO_B = "d79abdce-a97a-47cd-93a5-b9f0e99deb77"
SERNO_C = "ad424ef3-1085-4fe2-9210-67c07f307e0f"
LIST_PAGE = (
    '<a href="/ch/app/news/view?module=news&amp;id=1885&amp;serno='
    'fb1f7f6c-15b0-440e-b58b-c1d4ae6d42e6" '
    'title="刑事局破獲洗錢犯罪集團設立大量電商人頭公司案">x</a>'
    "<span>發布日期：115-12-24</span><span>更新日期：115-12-25</span>"
    '<a href="/ch/app/news/view?module=news&amp;id=1885&amp;serno='
    'D79ABDCE-A97A-47CD-93A5-B9F0E99DEB77" '
    'title="糖果藏毒"'
    ">x</a>"
    "<span>更新日期：115-12-23</span>"
    '<a href="/ch/app/news/view?module=news&amp;id=1885&amp;serno='
    'fb1f7f6c-15b0-440e-b58b-c1d4ae6d42e6" title="dup">dup</a>'
    '<a href="/ch/app/news/view?module=news&amp;id=2139&amp;serno='
    'fb1f7f6c-15b0-440e-b58b-aaaaaaaaaaaa">wrong id</a>'
    '<a href="https://www.npa.gov.tw/ch/app/news/view?module=news'
    '&amp;id=1885&amp;serno=fb1f7f6c-15b0-440e-b58b-bbbbbbbbbbbb">'
    "wrong host</a>"
    '<a href="/ch/app/news/view?module=news&amp;id=1885&amp;serno='
    'ad424ef3-1085-4fe2-9210-67c07f307e0f"><b>標題 &amp; 測試</b></a>'
    "<span>發布日期：115-13-01</span>"
)


class ListCaseNewsItemsTest(unittest.TestCase):
    def test_fixture_items(self):
        items = list_case_news_items(LIST_PAGE)
        self.assertEqual(len(items), 3)
        a, b, c = items
        self.assertEqual(a["serno"], SERNO_A)
        self.assertEqual(
            a["title"], "刑事局破獲洗錢犯罪集團設立大量電商人頭公司案"
        )
        self.assertEqual(a["published"], "2026-12-24")
        self.assertEqual(
            a["url"],
            "https://www.cib.npa.gov.tw/ch/app/news/view?module=news"
            "&id=1885&serno=" + SERNO_A,
        )
        self.assertEqual(b["serno"], SERNO_B)
        self.assertEqual(b["title"], "糖果藏毒")
        self.assertIsNone(b["published"])
        self.assertEqual(c["serno"], SERNO_C)
        self.assertEqual(c["title"], "標題 & 測試")
        self.assertIsNone(c["published"])

    def test_non_string_raises(self):
        with self.assertRaises(ValueError):
            list_case_news_items(None)


class CaseNewsSernoTest(unittest.TestCase):
    def test_official_view_url(self):
        self.assertEqual(
            case_news_serno(case_news_url(SERNO_A.upper())), SERNO_A
        )

    def test_rejects_non_official_urls(self):
        path = "/ch/app/news/view?module=news&id=1885&serno=" + SERNO_A
        self.assertIsNone(
            case_news_serno(
                "https://www.npa.gov.tw/ch/app/news/view?module=news"
                "&id=2139&serno=" + SERNO_A
            )
        )
        self.assertIsNone(
            case_news_serno(
                "https://www.cib.npa.gov.tw/ch/app/news/view?module=news"
                "&id=2139&serno=" + SERNO_A
            )
        )
        self.assertIsNone(
            case_news_serno("https://www.cib.npa.gov.tw:443" + path)
        )
        self.assertIsNone(
            case_news_serno("http://www.cib.npa.gov.tw" + path)
        )
        self.assertIsNone(
            case_news_serno(
                "https://www.cib.npa.gov.tw/ch/app/news/view?module=news"
                "&id=1885&serno=not-a-uuid"
            )
        )
        self.assertIsNone(case_news_serno(123))


class CaseNewsRecordTest(unittest.TestCase):
    def test_record_shape(self):
        items = list_case_news_items(LIST_PAGE)
        self.assertEqual(
            case_news_record(items[0]),
            {
                "kind": "cib_case_news",
                "external_id": "cib-news:" + SERNO_A,
                "title": "刑事局破獲洗錢犯罪集團設立大量電商人頭公司案",
                "case_number": "刑事警察局破案快訊",
                "event_date": "2026-12-24",
                "official_url": "https://www.cib.npa.gov.tw/ch/app/news"
                "/view?module=news&id=1885&serno=" + SERNO_A,
            },
        )

    def test_npa_url_returns_none(self):
        self.assertIsNone(
            case_news_record(
                {
                    "title": "標題",
                    "published": None,
                    "url": "https://www.npa.gov.tw/ch/app/news/view"
                    "?module=news&id=2139&serno=" + SERNO_A,
                }
            )
        )

    def test_invalid_items_raise(self):
        with self.assertRaises(ValueError):
            case_news_record(None)
        with self.assertRaises(ValueError):
            case_news_record(
                {
                    "title": "  ",
                    "published": None,
                    "url": case_news_url(SERNO_A),
                }
            )
        with self.assertRaises(ValueError):
            case_news_record(
                {
                    "title": "標題",
                    "published": 20261224,
                    "url": case_news_url(SERNO_A),
                }
            )

    def test_title_truncated_at_max(self):
        record = case_news_record(
            {
                "title": "題" * 200,
                "published": None,
                "url": case_news_url(SERNO_A),
            }
        )
        self.assertEqual(len(record["title"]), TITLE_MAX)

    def test_no_network_imports(self):
        self.assertEqual(
            CASE_NEWS_LIST_URL,
            "https://www.cib.npa.gov.tw/ch/app/news/list?module=news"
            "&id=1885",
        )
        source = (
            pathlib.Path(__file__).resolve().parent.parent
            / "national"
            / "cib_news.py"
        ).read_text(encoding="utf-8")
        for forbidden in ("import requests", "urllib.request", "http.client"):
            self.assertNotIn(forbidden, source)


if __name__ == "__main__":
    unittest.main()
