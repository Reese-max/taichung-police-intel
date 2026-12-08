"""Tests for capturing per-row doc_viewer paths on 書面質詢 list pages."""
import unittest

from national.tcc_dq import dq_catalog_records, list_dq_rows


def anchor(href, title):
    href_attr = f' href="{href}"' if href is not None else ""
    return f'<a{href_attr} title="{title}"><span class="taghover">{title}</span></a>'


def row(num, inner_html, date="115-10-13", councilor="徐 立信"):
    return (
        f'<li><span class="num">{num}</span><span class="date">{date}</span>'
        f'<span class="dept">警政衛生</span>'
        f'<span class="dept">第14屆第6次定期大會</span>'
        f'{inner_html}'
        f'<div class="readset"><p>摘要文字</p></div>'
        f'<span class="starpage">{councilor}</span></li>'
    )


def page(*rows):
    return "<ul>" + "".join(rows) + "</ul>"


class ViewerPathTests(unittest.TestCase):
    def test_captures_normalized_path_per_row(self):
        rows = list_dq_rows(page(
            row(1, anchor(
                "/pdf/index/doc_viewer.html?dataIndex=1&amp;fromPage=1",
                "關於萬華分局搜索")),
            row(2, anchor(
                "/pdf/index/doc_viewer.html?dataIndex=12&amp;fromPage=2",
                "警察勤務人力配置")),
        ))
        self.assertEqual(len(rows), 2)
        self.assertEqual(
            [r["viewer_path"] for r in rows],
            ["/pdf/index/doc_viewer.html?dataIndex=1&fromPage=1",
             "/pdf/index/doc_viewer.html?dataIndex=12&fromPage=2"])

    def test_absolute_gaz_url_is_normalized(self):
        rows = list_dq_rows(page(row(1, anchor(
            "https://gaz.tcc.gov.tw/pdf/index/doc_viewer.html"
            "?fromPage=3&dataIndex=007&x=y",
            "絕對網址"))))
        self.assertEqual(
            rows[0]["viewer_path"],
            "/pdf/index/doc_viewer.html?dataIndex=7&fromPage=3")

    def test_rejected_hrefs_yield_none(self):
        members = [
            row(1, anchor(None, "無連結屬性")),
            row(2, '<span class="taghover">沒有錨點</span>'),
            row(3, anchor(
                "https://evil.example/pdf/index/doc_viewer.html"
                "?dataIndex=1&fromPage=1", "外部主機")),
            row(4, anchor(
                "http://gaz.tcc.gov.tw/pdf/index/doc_viewer.html"
                "?dataIndex=1&fromPage=1", "明文http")),
            row(5, anchor("/pdf/viewer.html?id=abc", "非doc_viewer路徑")),
            row(6, anchor("/pdf/index/doc_viewer.html?dataIndex=1",
                          "缺少fromPage")),
            row(7, anchor("/pdf/index/doc_viewer.html?dataIndex=abc&fromPage=1",
                          "非數字dataIndex")),
            row(8, anchor("/pdf/index/doc_viewer.html?dataIndex=&fromPage=1",
                          "空dataIndex")),
            row(9, anchor("https://[invalid", "壞掉的網址")),
        ]
        rows = list_dq_rows(page(*members))
        self.assertEqual(len(rows), len(members))
        for item in rows:
            self.assertIsNone(item["viewer_path"])

    def test_first_matching_anchor_wins_and_title_kept(self):
        rows = list_dq_rows(page(row(1,
            '<a href="/other.html" title="標題">其他</a>'
            '<a href="/pdf/index/doc_viewer.html?dataIndex=5&amp;fromPage=9"'
            ' title="其他標題"><span class="taghover">其他標題</span></a>')))
        self.assertEqual(rows[0]["title"], "標題")
        self.assertEqual(
            rows[0]["viewer_path"],
            "/pdf/index/doc_viewer.html?dataIndex=5&fromPage=9")

    def test_catalog_records_do_not_carry_viewer_path(self):
        records = dq_catalog_records(list_dq_rows(page(
            row(1, anchor(
                "/pdf/index/doc_viewer.html?dataIndex=1&amp;fromPage=1",
                "關於萬華分局搜索")))))
        self.assertTrue(records)
        for record in records:
            self.assertNotIn("viewer_path", record)


if __name__ == "__main__":
    unittest.main()
