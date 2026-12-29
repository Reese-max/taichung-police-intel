"""Tests for parsing the cons.judicial.gov.tw judgment list page."""
import pathlib
import unittest

from national.cons_judgments import (
    JUDGMENT_LIST_URL,
    TITLE_MAX,
    judgment_id,
    judgment_record,
    judgment_url,
    list_judgment_items,
)


def block(href, case_number, decided, title):
    """One list entry, laid out as the site served it on 2026-12-26."""
    return (
        '<ul class="tcont flex">\n <li>\n  <span>判決日期</span>\n'
        f'  <div class="cont">\n   {decided}\n  </div>\n </li>\n'
        ' <li>\n  <span>判決字號</span>\n'
        f'  <div class="cont" title="{case_number}【{title}】">'
        f'<a target="_blank" href="{href}" title="判決內容(另開新視窗)" '
        f"style=''>{case_number}【{title}】</a></div>\n </li>\n</ul>\n"
    )


FIXTURE = (
    # The page also links every judgment from a number index; those are not entries.
    '<ul class="judgmentList"><li><a href="/docdata.aspx?fid=38&id=352999" '
    'title="115年憲判字第9號"><p>115年憲判字</p><p>第9號</p></a></li></ul>'
    '<ul class="thead flex"><li>判決日期</li><li>判決字號</li></ul>'
    + block('/docdata.aspx?fid=38&id=352825', "115年憲判字第8號", "2026-12-11", "收養兒少強制媒合服務案")
    + block('/docdata.aspx?fid=38&amp;id=352700', "115年 憲判字第7號", "115/10/08", "移民業務廣告事前審查案 &amp; 附帶")
    + block('https://evil.example/docdata.aspx?fid=38&amp;id=1', "115年憲判字第6號", "2026-09-01", "外站假連結案")
    + block('/docdata.aspx?fid=2122&amp;id=5', "115年憲判字第5號", "2026-08-01", "其他列表連結")
    + block('/docdata.aspx?fid=38&amp;id=352600', "114年憲判字第3號", "114-13-40", "某案")
    + block('/docdata.aspx?fid=38&amp;id=352825', "115年憲判字第8號", "2026-12-11", "重複列不同標題")
)


class ListJudgmentItemsTest(unittest.TestCase):
    def test_fixture_items(self):
        items = list_judgment_items(FIXTURE)
        self.assertEqual(len(items), 3)
        a, b, c = items
        self.assertEqual(a["id"], "352825")
        self.assertEqual(a["case_number"], "115年憲判字第8號")
        self.assertEqual(a["decided"], "2026-12-11")
        self.assertEqual(a["title"], "收養兒少強制媒合服務案")
        self.assertEqual(
            a["url"],
            "https://cons.judicial.gov.tw/docdata.aspx?fid=38&id=352825",
        )
        self.assertEqual(b["id"], "352700")
        self.assertEqual(b["case_number"], "115年憲判字第7號")
        self.assertEqual(b["decided"], "2026-10-08")
        self.assertIn("&", b["title"])
        self.assertEqual(b["url"], judgment_url("352700"))
        self.assertEqual(c["id"], "352600")
        self.assertEqual(c["case_number"], "114年憲判字第3號")
        self.assertIsNone(c["decided"])
        self.assertEqual(c["url"], judgment_url("352600"))

    def test_non_string_raises(self):
        with self.assertRaises(ValueError):
            list_judgment_items(None)

    def test_page_without_rows(self):
        self.assertEqual(list_judgment_items("<p>無</p>"), [])


class JudgmentIdTest(unittest.TestCase):
    def test_official_url(self):
        self.assertEqual(
            judgment_id(
                "https://cons.judicial.gov.tw/docdata.aspx"
                "?fid=38&id=352825"
            ),
            "352825",
        )

    def test_rejects_non_official_urls(self):
        base = "/docdata.aspx?fid=38&id=352825"
        self.assertIsNone(
            judgment_id("http://cons.judicial.gov.tw" + base)
        )
        self.assertIsNone(
            judgment_id("https://cons.judicial.gov.tw:8443" + base)
        )
        self.assertIsNone(judgment_id("https://evil.example" + base))
        self.assertIsNone(
            judgment_id(
                "https://cons.judicial.gov.tw/docdata.aspx"
                "?fid=2122&id=352825"
            )
        )
        self.assertIsNone(
            judgment_id(
                "https://cons.judicial.gov.tw/docdata.aspx"
                "?fid=38&id=352825&id=352700"
            )
        )
        self.assertIsNone(
            judgment_id(
                "https://cons.judicial.gov.tw/docdata.aspx?fid=38&id=abc"
            )
        )
        self.assertIsNone(
            judgment_id(
                "https://cons.judicial.gov.tw/docdata.aspx?fid=38&id=0123"
            )
        )
        self.assertIsNone(judgment_id(None))


class JudgmentRecordTest(unittest.TestCase):
    def test_record_shape(self):
        items = list_judgment_items(FIXTURE)
        self.assertEqual(
            judgment_record(items[0]),
            {
                "kind": "constitutional_judgment",
                "external_id": "cons-judgment:352825",
                "title": "收養兒少強制媒合服務案",
                "case_number": "115年憲判字第8號",
                "event_date": "2026-12-11",
                "official_url": "https://cons.judicial.gov.tw/docdata.aspx"
                "?fid=38&id=352825",
            },
        )

    def test_foreign_url_returns_none(self):
        self.assertIsNone(
            judgment_record(
                {
                    "case_number": "115年憲判字第8號",
                    "title": "標題",
                    "decided": None,
                    "url": "https://evil.example/x",
                }
            )
        )

    def test_invalid_items_raise(self):
        with self.assertRaises(ValueError):
            judgment_record(None)
        with self.assertRaises(ValueError):
            judgment_record(
                {
                    "case_number": "115年憲判字第8號",
                    "title": "   ",
                    "decided": None,
                    "url": judgment_url("352825"),
                }
            )
        with self.assertRaises(ValueError):
            judgment_record(
                {
                    "case_number": "115年憲判字第8號",
                    "title": "標題",
                    "decided": 123,
                    "url": judgment_url("352825"),
                }
            )
        with self.assertRaises(ValueError):
            judgment_record(
                {
                    "case_number": "abc",
                    "title": "標題",
                    "decided": None,
                    "url": judgment_url("352825"),
                }
            )

    def test_title_truncated_at_max(self):
        record = judgment_record(
            {
                "case_number": "115年憲判字第8號",
                "title": "題" * 200,
                "decided": None,
                "url": judgment_url("352825"),
            }
        )
        self.assertEqual(len(record["title"]), TITLE_MAX)

    def test_no_network_imports(self):
        self.assertEqual(
            JUDGMENT_LIST_URL,
            "https://cons.judicial.gov.tw/judcurrentNew1.aspx?fid=38",
        )
        source = (
            pathlib.Path(__file__).resolve().parent.parent
            / "national"
            / "cons_judgments.py"
        ).read_text(encoding="utf-8")
        for forbidden in ("import requests", "urllib.request", "http.client"):
            self.assertNotIn(forbidden, source)


if __name__ == "__main__":
    unittest.main()
