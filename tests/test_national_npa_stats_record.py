"""Tests for mapping parsed NPA 警政統計通報 covers to national records."""
import unittest

from national.npa_stats import bulletin_record, parse_bulletin_cover

URL = "https://www.npa.gov.tw/ch/app/data/doc?module=wg057&detailNo=1579789907709136896&type=s"

SAMPLE = (
    "- 1 - 警政統計通報 （115年第 50週） 警政署統計室 115年 12月 9日 "
    "115年1月至10月65歲以上失蹤人口以「失智症走失」占4成最多"
)

COVER = {"roc_year": 115, "week": 48, "published": None, "excerpt": None}


class BulletinRecordTest(unittest.TestCase):
    def test_sample_cover_record(self):
        self.assertEqual(
            bulletin_record(parse_bulletin_cover(SAMPLE), URL),
            {
                "kind": "stats_bulletin",
                "external_id": "npa-bulletin:1579789907709136896",
                "title": "警政統計通報（115年第50週）：115年1月至10月65歲以上失蹤人口以「失智症走失」占4成最多",
                "case_number": "警政統計通報",
                "event_date": "2026-12-09",
                "official_url": URL,
            },
        )

    def test_no_date_no_excerpt(self):
        record = bulletin_record(COVER, URL)
        self.assertEqual(record["title"], "警政統計通報（115年第48週）")
        self.assertIsNone(record["event_date"])

    def test_blank_excerpt_omitted(self):
        record = bulletin_record(dict(COVER, excerpt="   "), URL)
        self.assertEqual(record["title"], "警政統計通報（115年第48週）")

    def test_bad_urls_return_none(self):
        bad_urls = [
            "http://www.npa.gov.tw/ch/app/data/doc?module=wg057&detailNo=1579789907709136896&type=s",
            "https://npa.gov.tw.evil.example/ch/app/data/doc?module=wg057&detailNo=1579789907709136896&type=s",
            "https://www.npa.gov.tw/ch/app/data/list?module=wg057&detailNo=1579789907709136896&type=s",
            "https://www.npa.gov.tw/ch/app/data/doc?module=wg051&detailNo=1579789907709136896&type=s",
            "https://www.npa.gov.tw/ch/app/data/doc?module=wg057&detailNo=abc&type=s",
            "https://www.npa.gov.tw/ch/app/data/doc?module=wg057&type=s",
            "https://www.npa.gov.tw:8443/ch/app/data/doc?module=wg057&detailNo=1",
        ]
        for bad in bad_urls:
            self.assertIsNone(bulletin_record(COVER, bad), bad)

    def test_invalid_inputs_raise(self):
        with self.assertRaises(ValueError):
            bulletin_record(None, URL)
        with self.assertRaises(ValueError):
            bulletin_record(dict(COVER, week="50"), URL)
        with self.assertRaises(ValueError):
            bulletin_record(dict(COVER, roc_year=True), URL)
        with self.assertRaises(ValueError):
            bulletin_record(dict(COVER, published=20261209), URL)
        with self.assertRaises(ValueError):
            bulletin_record(COVER, None)

    def test_record_shape(self):
        record = bulletin_record(parse_bulletin_cover(SAMPLE), URL)
        self.assertEqual(
            set(record),
            {"kind", "external_id", "title", "case_number", "event_date", "official_url"},
        )
        for value in record.values():
            self.assertIsInstance(value, str)


if __name__ == "__main__":
    unittest.main()
