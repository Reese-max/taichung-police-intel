"""Tests for doc_viewer viewer_path capture in Taipei 書面質詢 list rows."""
import unittest

from national.tcc_dq import dq_catalog_records, list_dq_rows


def row(num, date="115-10-13", title="質詢標題", councilor="徐 立信",
        href=None, extra_anchor=""):
    href_attr = f' href="{href}"' if href is not None else ""
    return (
        f'<li><span class="num">{num}</span><span class="date">{date}</span>'
        f'<span class="dept">警政衛生</span>'
        f'<span class="dept">第14屆第6次定期大會</span>'
        f'{extra_anchor}'
        f'<a{href_attr} title="{title}">'
        f'<span class="taghover">{title}</span></a>'
        f'<div class="readset"><p>摘要文字</p></div>'
        f'<span class="starpage">{councilor}</span></li>'
    )


def page(*rows):
    return "<ul>" + "".join(rows) + "</ul>"


class ViewerPathTests(unittest.TestCase):
    def test_relative_doc_viewer_hrefs(self):
        rows = list_dq_rows(page(
            row(1, href="/pdf/index/doc_viewer.html?dataIndex=1&amp;fromPage=1"),
            row(2, href="/pdf/index/doc_viewer.html?dataIndex=12&amp;fromPage=2"),
        ))
        self.assertEqual(len(rows), 2)
        self.assertEqual(
            rows[0]["viewer_path"],
            "/pdf/index/doc_viewer.html?dataIndex=1&fromPage=1")
        self.assertEqual(
            rows[1]["viewer_path"],
            "/pdf/index/doc_viewer.html?dataIndex=12&fromPage=2")

    def test_absolute_https_gaz_href_normalized(self):
        rows = list_dq_rows(page(row(
            1,
            href="https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html"
                 "?fromPage=3&dataIndex=007&x=y")))
        self.assertEqual(len(rows), 1)
        self.assertEqual(
            rows[0]["viewer_path"],
            "/pdf/index/doc_viewer.html?dataIndex=7&fromPage=3")

    def test_viewer_path_none_for_bad_hrefs(self):
        rows = list_dq_rows(page(
            row(1),
            row(2, href="https://evil.example/pdf/index/doc_viewer.html"
                       "?dataIndex=1&amp;fromPage=1"),
            row(3, href="http://gaz.tcc.gov.tw/pdf/index/doc_viewer.html"
                       "?dataIndex=1&amp;fromPage=1"),
            row(4, href="/pdf/viewer.html?id=abc"),
            row(5, href="/pdf/index/doc_viewer.html?dataIndex=1"),
            row(6, href="/pdf/index/doc_viewer.html?dataIndex=abc&amp;fromPage=1"),
            row(7, href="/pdf/index/doc_viewer.html?dataIndex=&amp;fromPage=1"),
        ))
        self.assertEqual(len(rows), 7)
        for r in rows:
            self.assertIsNone(r["viewer_path"])

    def test_first_matching_anchor_wins_and_title_kept(self):
        rows = list_dq_rows(page(row(
            1,
            href="/pdf/index/doc_viewer.html?dataIndex=5&amp;fromPage=2",
            title="質詢標題",
            extra_anchor='<a href="/other.html" title="標題"></a>')))
        self.assertEqual(len(rows), 1)
        self.assertEqual(
            rows[0]["viewer_path"],
            "/pdf/index/doc_viewer.html?dataIndex=5&fromPage=2")
        self.assertEqual(rows[0]["title"], "標題")

    def test_catalog_records_drop_viewer_path(self):
        records = dq_catalog_records(list_dq_rows(page(
            row(1, href="/pdf/index/doc_viewer.html?dataIndex=1&amp;fromPage=1"))))
        self.assertEqual(len(records), 1)
        self.assertNotIn("viewer_path", records[0])


if __name__ == "__main__":
    unittest.main()
