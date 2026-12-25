"""Tests for parsing the cons.judicial.gov.tw 大法官解釋 list page."""
import pathlib
import unittest

from national.cons_interpretations import (
    INTERPRETATION_LIST_URL,
    TITLE_MAX,
    interpretation_id,
    interpretation_list_page_url,
    interpretation_record,
    interpretation_url,
    list_interpretation_items,
)


FIXTURE = (
    '<ul class="thead flex">'
    "<li>解釋字號</li><li>解釋公布日期</li><li>解釋爭點</li>"
    "</ul>"
    '<ul class="tcont flex">'
    '<li><a href="/docdata.aspx?fid=100&amp;id=325335" '
    'target="_blank">'
    "釋字第813號【歷史建築所定著之土地為第三人所有之補償案】</a></li>"
    "<li>2021-12-24</li>"
    "<li>爭點文字甲</li>"
    "</ul>"
    '<ul class="tcont flex">'
    '<li><a href="/docdata.aspx?fid=100&amp;id=325300">'
    "釋字第 812 號</a></li>"
    "<li>110/12/10</li>"
    "<li>強制工作案 &amp; 附帶</li>"
    "</ul>"
    '<ul class="tcont flex">'
    '<li><a href="https://evil.example/docdata.aspx?fid=100&amp;id=1">'
    "釋字第811號【外站假連結案】</a></li>"
    "<li>2021-10-22</li>"
    "<li>外站爭點</li>"
    "</ul>"
    '<ul class="tcont flex">'
    '<li><a href="/docdata.aspx?fid=38&amp;id=5">'
    "釋字第810號【裁判列表連結案】</a></li>"
    "<li>2021-10-01</li>"
    "<li>他表爭點</li>"
    "</ul>"
    '<ul class="tcont flex">'
    '<li><a href="/docdata.aspx?fid=100&amp;id=324000">'
    "釋字第535號【警察勤務條例實施臨檢案】</a></li>"
    "<li>2001-13-40</li>"
    "<li>臨檢要件爭點</li>"
    "</ul>"
    '<ul class="tcont flex">'
    '<li><a href="/docdata.aspx?fid=100&amp;id=325335">'
    "釋字第813號【重複列不同標題】</a></li>"
    "<li>2021-12-24</li>"
    "<li>重複爭點</li>"
    "</ul>"
)


class ListInterpretationItemsTest(unittest.TestCase):
    def test_fixture_items(self):
        items = list_interpretation_items(FIXTURE)
        self.assertEqual(
            [item["id"] for item in items],
            ["325335", "325300", "324000"],
        )
        a, b, c = items
        self.assertEqual(a["case_number"], "釋字第813號")
        self.assertEqual(
            a["title"], "歷史建築所定著之土地為第三人所有之補償案"
        )
        self.assertEqual(a["decided"], "2021-12-24")
        self.assertEqual(
            a["url"],
            "https://cons.judicial.gov.tw/docdata.aspx?fid=100&id=325335",
        )
        self.assertEqual(b["case_number"], "釋字第812號")
        self.assertEqual(b["decided"], "2021-12-10")
        self.assertIn("&", b["title"])
        self.assertTrue(b["title"].startswith("強制工作案"))
        self.assertEqual(b["url"], interpretation_url("325300"))
        self.assertEqual(c["case_number"], "釋字第535號")
        self.assertIsNone(c["decided"])
        self.assertEqual(c["title"], "警察勤務條例實施臨檢案")
        self.assertEqual(c["url"], interpretation_url("324000"))

    def test_non_string_raises(self):
        with self.assertRaises(ValueError):
            list_interpretation_items(None)

    def test_page_without_blocks(self):
        self.assertEqual(list_interpretation_items("<p>無</p>"), [])
        self.assertEqual(
            list_interpretation_items(
                '<ul class="thead flex"><li>欄</li></ul>'
            ),
            [],
        )


class InterpretationIdTest(unittest.TestCase):
    def test_official_url(self):
        self.assertEqual(
            interpretation_id(
                "https://cons.judicial.gov.tw/docdata.aspx"
                "?fid=100&id=325335"
            ),
            "325335",
        )

    def test_rejects_non_official_urls(self):
        base = "/docdata.aspx?fid=100&id=325335"
        self.assertIsNone(
            interpretation_id("http://cons.judicial.gov.tw" + base)
        )
        self.assertIsNone(
            interpretation_id("https://cons.judicial.gov.tw:8443" + base)
        )
        self.assertIsNone(interpretation_id("https://evil.example" + base))
        self.assertIsNone(
            interpretation_id(
                "https://cons.judicial.gov.tw/docdata.aspx"
                "?fid=38&id=325335"
            )
        )
        self.assertIsNone(
            interpretation_id(
                "https://cons.judicial.gov.tw/docdata.aspx"
                "?fid=100&id=325335&id=325300"
            )
        )
        self.assertIsNone(
            interpretation_id(
                "https://cons.judicial.gov.tw/docdata.aspx?fid=100&id=abc"
            )
        )
        self.assertIsNone(
            interpretation_id(
                "https://cons.judicial.gov.tw/docdata.aspx?fid=100&id=0123"
            )
        )
        self.assertIsNone(interpretation_id(None))


class InterpretationListPageUrlTest(unittest.TestCase):
    def test_page_urls(self):
        self.assertEqual(
            interpretation_list_page_url(0), INTERPRETATION_LIST_URL
        )
        self.assertTrue(
            interpretation_list_page_url(1).endswith(
                "fid=2195&page=2&tab=1"
            )
        )

    def test_invalid_pages_raise(self):
        for bad in (-1, True, "1"):
            with self.assertRaises(ValueError):
                interpretation_list_page_url(bad)


class InterpretationRecordTest(unittest.TestCase):
    def test_record_shape(self):
        items = list_interpretation_items(FIXTURE)
        self.assertEqual(
            interpretation_record(items[0]),
            {
                "kind": "constitutional_interpretation",
                "external_id": "cons-interpretation:325335",
                "title": "歷史建築所定著之土地為第三人所有之補償案",
                "case_number": "釋字第813號",
                "event_date": "2021-12-24",
                "official_url": "https://cons.judicial.gov.tw/docdata.aspx"
                "?fid=100&id=325335",
            },
        )

    def test_foreign_url_returns_none(self):
        self.assertIsNone(
            interpretation_record(
                {
                    "case_number": "釋字第813號",
                    "title": "標題",
                    "decided": None,
                    "url": "https://evil.example/x",
                }
            )
        )

    def test_invalid_items_raise(self):
        with self.assertRaises(ValueError):
            interpretation_record(None)
        with self.assertRaises(ValueError):
            interpretation_record(
                {
                    "case_number": "釋字第813號",
                    "title": "   ",
                    "decided": None,
                    "url": interpretation_url("325335"),
                }
            )
        with self.assertRaises(ValueError):
            interpretation_record(
                {
                    "case_number": "釋字第813號",
                    "title": "標題",
                    "decided": 123,
                    "url": interpretation_url("325335"),
                }
            )
        with self.assertRaises(ValueError):
            interpretation_record(
                {
                    "case_number": "abc",
                    "title": "標題",
                    "decided": None,
                    "url": interpretation_url("325335"),
                }
            )

    def test_title_truncated_at_max(self):
        record = interpretation_record(
            {
                "case_number": "釋字第813號",
                "title": "題" * 200,
                "decided": None,
                "url": interpretation_url("325335"),
            }
        )
        self.assertEqual(len(record["title"]), TITLE_MAX)

    def test_no_network_imports(self):
        self.assertEqual(
            INTERPRETATION_LIST_URL,
            "https://cons.judicial.gov.tw/judcurrent.aspx?fid=2195",
        )
        source = (
            pathlib.Path(__file__).resolve().parent.parent
            / "national"
            / "cons_interpretations.py"
        ).read_text(encoding="utf-8")
        for forbidden in ("import requests", "urllib.request", "http.client"):
            self.assertNotIn(forbidden, source)


if __name__ == "__main__":
    unittest.main()
