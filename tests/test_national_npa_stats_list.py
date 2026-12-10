"""Tests for listing official document links from the NPA bulletin list page."""
import unittest

from national.npa_stats import bulletin_detail_no, list_bulletin_docs

DOC_1 = "https://www.npa.gov.tw/ch/app/data/doc?module=wg057&detailNo=1579789907709136896&type=s"
DOC_2 = "https://www.npa.gov.tw/ch/app/data/doc?module=wg057&detailNo=1577000000000000000&type=s"

PAGE = """
<html><body>
<ul class="list">
  <li><a href="/ch/app/data/doc?module=wg057&amp;detailNo=1579789907709136896&amp;type=s" title="115年第50週(pdf)">115年第50週</a></li>
  <li><A HREF='https://www.npa.gov.tw/ch/app/data/doc?module=wg057&detailNo=1577000000000000000&type=s'>115年第49週</A></li>
  <li><a href="/ch/app/data/doc?module=wg057&detailNo=1579789907709136896">duplicate</a></li>
  <li><a href="/ch/app/data/doc?module=wg051&detailNo=42&type=s">other module</a></li>
  <li><a href="/ch/app/data/list?module=wg057&id=2218">back to list</a></li>
  <li><a href="https://npa.gov.tw.evil.example/ch/app/data/doc?module=wg057&detailNo=9">phishing</a></li>
  <li><a href="/ch/app/data/doc?module=wg057&detailNo=abc">not numeric</a></li>
  <li><a>no href</a></li>
  <li><a href="javascript:void(0)">js</a></li>
</ul>
</body></html>
"""


class ListBulletinDocsTest(unittest.TestCase):
    def test_returns_official_doc_links_in_page_order(self):
        self.assertEqual(list_bulletin_docs(PAGE), [DOC_1, DOC_2])

    def test_empty_and_anchorless_pages(self):
        self.assertEqual(list_bulletin_docs(""), [])
        self.assertEqual(list_bulletin_docs("<html><body><p>no links</p></body></html>"), [])

    def test_non_string_raises(self):
        with self.assertRaises(ValueError):
            list_bulletin_docs(None)
        with self.assertRaises(ValueError):
            list_bulletin_docs(b"<a>")


class BulletinDetailNoTest(unittest.TestCase):
    def test_official_doc_url(self):
        self.assertEqual(bulletin_detail_no(DOC_1), "1579789907709136896")

    def test_non_string_returns_none(self):
        self.assertIsNone(bulletin_detail_no(None))

    def test_bad_urls_return_none(self):
        bad_urls = [
            "http://www.npa.gov.tw/ch/app/data/doc?module=wg057&detailNo=1579789907709136896&type=s",
            "https://www.npa.gov.tw:8443/ch/app/data/doc?module=wg057&detailNo=1",
            "https://www.npa.gov.tw:/ch/app/data/doc?module=wg057&detailNo=1",
            "https://www.npa.gov.tw/ch/app/data/doc?module=wg057&detailNo=1&detailNo=2",
        ]
        for bad in bad_urls:
            self.assertIsNone(bulletin_detail_no(bad), bad)


if __name__ == "__main__":
    unittest.main()
