"""Tests for parsing NPA 警政統計通報 bulletin PDF cover-page text."""
import pathlib
import unittest

from national.npa_stats import BULLETIN_LIST_URL, EXCERPT_MAX, parse_bulletin_cover


SAMPLE = (
    "- 1 - 警政統計通報 （115年第 50週） 警政署統計室 115年 12月 9日 "
    "115年1月至10月65歲以上失蹤人口以「失智症走失」占4成最多"
)


class ParseBulletinCoverTest(unittest.TestCase):
    def test_sample_cover(self):
        self.assertEqual(
            parse_bulletin_cover(SAMPLE),
            {
                "roc_year": 115,
                "week": 50,
                "published": "2026-12-09",
                "excerpt": "115年1月至10月65歲以上失蹤人口以「失智症走失」占4成最多",
            },
        )

    def test_multiline_input(self):
        text = (
            "警政統計通報\n（115年第48週）\n警政署統計室\n115年11月25日\n"
            "115年前3季查獲外籍嫌疑犯8,705人，\n涉公共危險及詐欺案合計逾5成"
        )
        result = parse_bulletin_cover(text)
        self.assertEqual(result["week"], 48)
        self.assertEqual(result["published"], "2026-11-25")
        self.assertEqual(
            result["excerpt"],
            "115年前3季查獲外籍嫌疑犯8,705人， 涉公共危險及詐欺案合計逾5成",
        )

    def test_halfwidth_parentheses(self):
        text = "警政統計通報 (115年第46週) 警政署統計室 115年11月11日 違規停車減少"
        result = parse_bulletin_cover(text)
        self.assertEqual(result["week"], 46)
        self.assertEqual(result["published"], "2026-11-11")
        self.assertEqual(result["excerpt"], "違規停車減少")

    def test_excerpt_truncated_at_max(self):
        text = "警政統計通報（115年第50週）115年12月9日 " + "字" * 300
        result = parse_bulletin_cover(text)
        self.assertEqual(EXCERPT_MAX, 120)
        self.assertEqual(len(result["excerpt"]), 120)

    def test_missing_header_returns_none(self):
        self.assertIsNone(parse_bulletin_cover("警政署統計室 115年12月9日 內文"))

    def test_week_out_of_range_returns_none(self):
        self.assertIsNone(parse_bulletin_cover("警政統計通報（115年第0週）115年12月9日"))
        self.assertIsNone(parse_bulletin_cover("警政統計通報（115年第54週）115年12月9日"))

    def test_impossible_date_keeps_excerpt(self):
        text = "警政統計通報（115年第6週）115年2月30日 標題文字"
        result = parse_bulletin_cover(text)
        self.assertIsNone(result["published"])
        self.assertEqual(result["excerpt"], "標題文字")

    def test_no_date_after_header(self):
        result = parse_bulletin_cover("警政統計通報（115年第50週）警政署統計室")
        self.assertIsNone(result["published"])
        self.assertIsNone(result["excerpt"])

    def test_date_with_nothing_after(self):
        result = parse_bulletin_cover("警政統計通報（115年第50週）115年12月9日")
        self.assertEqual(result["published"], "2026-12-09")
        self.assertIsNone(result["excerpt"])

    def test_non_string_raises(self):
        with self.assertRaises(ValueError):
            parse_bulletin_cover(None)
        with self.assertRaises(ValueError):
            parse_bulletin_cover(b"x")

    def test_no_network_imports(self):
        self.assertEqual(
            BULLETIN_LIST_URL,
            "https://www.npa.gov.tw/ch/app/data/list?module=wg057&id=2218",
        )
        source = (
            pathlib.Path(__file__).resolve().parent.parent
            / "national"
            / "npa_stats.py"
        ).read_text(encoding="utf-8")
        for forbidden in ("import requests", "urllib.request", "http.client"):
            self.assertNotIn(forbidden, source)


if __name__ == "__main__":
    unittest.main()
