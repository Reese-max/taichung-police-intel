"""Tests for parsing the NPA law-order list page into records."""
import pathlib
import unittest

from national.npa_law_orders import (
    LAW_ORDER_LIST_URL,
    TITLE_MAX,
    law_order_record,
    law_order_serno,
    law_order_url,
    list_law_order_items,
)


SERNO_A = "fad4f09d-a5b9-48f5-b0d7-8a649747fddf"
SERNO_B = "0b2c3d4e-1111-2222-3333-444455556666"
SERNO_C = "ccddeff0-0000-1111-2222-333344445555"
LIST_PAGE = (
    '<a href="/ch/app/data/view?module=wg076&amp;id=2306&amp;serno='
    'FAD4F09D-A5B9-48F5-B0D7-8A649747FDDF" '
    'title="修正「警察人員陞遷辦法」部分條文">修正「警察人員…</a>'
    "<span>更新日期：115-12-11</span>"
    '<a href="/ch/app/data/doc?module=wg076&amp;detailNo='
    '0946-4A09-1111-2222&amp;type=s">附件0946-4A09對照表</a>'
    '<a href="https://evil.example/ch/app/data/view?module=wg076&amp;'
    'id=2306&amp;serno=0b2c3d4e-1111-2222-3333-777788889999">evil</a>'
    '<a href="/ch/app/data/view?module=wg076&amp;id=2305&amp;serno='
    '0b2c3d4e-1111-2222-3333-aaaaaaaaaaaa">草案預告</a>'
    '<a href="/ch/app/data/view?module=wg076&amp;id=2306&amp;serno='
    '0B2C3D4E-1111-2222-3333-444455556666">'
    "訂定「採樣 &amp; 檢定辦法」</a>"
    "<span>發布日期：2026-12-09</span>"
    '<a href="/ch/app/data/view?module=wg076&amp;id=2306&amp;serno='
    'CCDDEFF0-0000-1111-2222-333344445555" title="廢止某辦法">x</a>'
    "<span>更新日期：115-13-40</span>"
    '<a href="/ch/app/data/view?module=wg076&amp;id=2306&amp;serno='
    'fad4f09d-a5b9-48f5-b0d7-8a649747fddf" title="dup">dup</a>'
)


class ListLawOrderItemsTest(unittest.TestCase):
    def test_fixture_items(self):
        items = list_law_order_items(LIST_PAGE)
        self.assertEqual(len(items), 3)
        a, b, c = items
        self.assertEqual(a["serno"], SERNO_A)
        self.assertEqual(a["title"], "修正「警察人員陞遷辦法」部分條文")
        self.assertEqual(a["published"], "2026-12-11")
        self.assertEqual(a["url"], law_order_url(SERNO_A))
        self.assertEqual(b["serno"], SERNO_B)
        self.assertIn("&", b["title"])
        self.assertEqual(b["published"], "2026-12-09")
        self.assertEqual(b["url"], law_order_url(SERNO_B))
        self.assertEqual(c["serno"], SERNO_C)
        self.assertIsNone(c["published"])
        self.assertEqual(c["url"], law_order_url(SERNO_C))

    def test_non_string_raises(self):
        with self.assertRaises(ValueError):
            list_law_order_items(None)

    def test_page_without_links(self):
        self.assertEqual(list_law_order_items("<p>沒有連結</p>"), [])


class LawOrderSernoTest(unittest.TestCase):
    def test_official_view_url(self):
        self.assertEqual(
            law_order_serno(
                "https://www.npa.gov.tw/ch/app/data/view?module=wg076"
                "&id=2306&serno=FAD4F09D-A5B9-48F5-B0D7-8A649747FDDF"
            ),
            SERNO_A,
        )

    def test_rejects_non_official_urls(self):
        base = "/ch/app/data/view?module=wg076&id=2306&serno=" + SERNO_A
        self.assertIsNone(law_order_serno("http://www.npa.gov.tw" + base))
        self.assertIsNone(
            law_order_serno("https://www.npa.gov.tw:8443" + base)
        )
        self.assertIsNone(law_order_serno("https://evil.example" + base))
        self.assertIsNone(
            law_order_serno(
                "https://www.npa.gov.tw/ch/app/data/view?module=wg076"
                "&id=2305&serno=" + SERNO_A
            )
        )
        self.assertIsNone(
            law_order_serno(
                "https://www.npa.gov.tw/ch/app/data/view?module=wg057"
                "&id=2306&serno=" + SERNO_A
            )
        )
        self.assertIsNone(
            law_order_serno(
                "https://www.npa.gov.tw" + base + "&serno=" + SERNO_B
            )
        )
        self.assertIsNone(
            law_order_serno(
                "https://www.npa.gov.tw/ch/app/data/view?module=wg076"
                "&id=2306&serno=0946-4A09"
            )
        )
        self.assertIsNone(law_order_serno(None))


class LawOrderRecordTest(unittest.TestCase):
    def test_record_shape(self):
        items = list_law_order_items(LIST_PAGE)
        self.assertEqual(
            law_order_record(items[0]),
            {
                "kind": "police_law_order",
                "external_id": "npa-law-order:" + SERNO_A,
                "title": "修正「警察人員陞遷辦法」部分條文",
                "case_number": "警政署法規命令發布",
                "event_date": "2026-12-11",
                "official_url": "https://www.npa.gov.tw/ch/app/data/view"
                "?module=wg076&id=2306&serno=" + SERNO_A,
            },
        )

    def test_foreign_url_returns_none(self):
        self.assertIsNone(
            law_order_record(
                {
                    "title": "標題",
                    "published": None,
                    "url": "https://evil.example/x",
                }
            )
        )

    def test_invalid_items_raise(self):
        with self.assertRaises(ValueError):
            law_order_record(None)
        with self.assertRaises(ValueError):
            law_order_record(
                {
                    "title": "   ",
                    "published": None,
                    "url": law_order_url(SERNO_A),
                }
            )
        with self.assertRaises(ValueError):
            law_order_record(
                {
                    "title": "標題",
                    "published": 123,
                    "url": law_order_url(SERNO_A),
                }
            )

    def test_title_truncated_at_max(self):
        record = law_order_record(
            {
                "title": "題" * 200,
                "published": None,
                "url": law_order_url(SERNO_A),
            }
        )
        self.assertEqual(len(record["title"]), TITLE_MAX)

    def test_no_network_imports(self):
        self.assertEqual(
            LAW_ORDER_LIST_URL,
            "https://www.npa.gov.tw/ch/app/data/list?module=wg076&id=2306",
        )
        source = (
            pathlib.Path(__file__).resolve().parent.parent
            / "national"
            / "npa_law_orders.py"
        ).read_text(encoding="utf-8")
        for forbidden in ("import requests", "urllib.request", "http.client"):
            self.assertNotIn(forbidden, source)


if __name__ == "__main__":
    unittest.main()
