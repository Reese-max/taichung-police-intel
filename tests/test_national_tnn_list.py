"""Tests for listing Tainan council proceedings PDFs from the download list page."""
import unittest
import urllib.parse

from national.tnn_list import list_proceedings_pdfs

REGULAR_FILE = "臺南市議會第4屆第6次定期會議事錄.pdf"
EXTRA_FILE = "臺南市議會第4屆第10次臨時會議事錄.pdf"
REGULAR_URL = (
    "https://www.tncc.gov.tw/warehouse/ORCA/" + urllib.parse.quote(REGULAR_FILE)
)
EXTRA_URL = (
    "https://www.tncc.gov.tw/warehouse/ORCA/" + urllib.parse.quote(EXTRA_FILE)
)

ROW_A = (
    "<tr><td>2026/6/30</td>"
    "<td>臺南市議會第4屆第6次定期會議事錄</td>"
    '<td><a href="warehouse/ORCA/a.zip"><img src="images_icon/zip.gif"></a>'
    '<a href="warehouse/ORCA/' + REGULAR_FILE + '">'
    '<img src="images_icon/pdf.gif"></a></td></tr>'
)
ROW_B = (
    "<tr><td>2026/7/8</td>"
    "<td>臺南市議會第4屆第10次臨時會議事錄</td>"
    '<td><a href="warehouse/ORCA/' + urllib.parse.quote(EXTRA_FILE) + '">'
    '<img src="images_icon/pdf.gif"></a></td></tr>'
)
ROW_C = (
    "<tr><td>2026/5/1</td><td>會議紀錄</td>"
    '<td><a href="warehouse/ORCA/c.pdf">'
    '<img src="images_icon/pdf.gif"></a></td></tr>'
)
ROW_D = (
    "<tr><td>2026/2/30</td>"
    "<td>臺南市議會第4屆第5次定期會議事錄</td>"
    '<td><a href="https://example.com/warehouse/x.pdf">'
    '<img src="images_icon/pdf.gif"></a>'
    '<a href="warehouse/ORCA/d.pdf?x=1">'
    '<img src="images_icon/pdf.gif"></a></td></tr>'
)

PAGE_HTML = (
    '<table class="table-colored"><thead>'
    "<tr><th>刊登日期</th><th>標題名稱</th><th>檔案下載</th></tr>"
    "</thead><tbody>" + ROW_A + ROW_B + ROW_C + ROW_D + ROW_A + "</tbody></table>"
)

BAD_DATE_HTML = (
    '<table class="table-colored"><tbody>'
    "<tr><td>2026/2/30</td>"
    "<td>臺南市議會第4屆第5次定期會議事錄</td>"
    '<td><a href="warehouse/ORCA/e.pdf">'
    '<img src="images_icon/pdf.gif"></a></td></tr>'
    "</tbody></table>"
)


class ListProceedingsPdfsTests(unittest.TestCase):
    def test_filters_normalises_and_deduplicates_links(self):
        self.assertEqual(
            list_proceedings_pdfs(PAGE_HTML),
            [
                {
                    "title": "臺南市議會第4屆第6次定期會議事錄",
                    "kind": "regular",
                    "published_on": "2026-06-30",
                    "url": REGULAR_URL,
                },
                {
                    "title": "臺南市議會第4屆第10次臨時會議事錄",
                    "kind": "extraordinary",
                    "published_on": "2026-07-08",
                    "url": EXTRA_URL,
                },
            ],
        )

    def test_invalid_publish_date_yields_none(self):
        self.assertEqual(
            list_proceedings_pdfs(BAD_DATE_HTML),
            [
                {
                    "title": "臺南市議會第4屆第5次定期會議事錄",
                    "kind": "regular",
                    "published_on": None,
                    "url": "https://www.tncc.gov.tw/warehouse/ORCA/e.pdf",
                }
            ],
        )

    def test_empty_query_and_fragment_rejected(self):
        page = (
            '<table class="table-colored"><tbody>'
            "<tr><td>2026/6/30</td>"
            "<td>臺南市議會第4屆第6次定期會議事錄</td>"
            '<td><a href="warehouse/ORCA/d.pdf?">'
            '<img src="images_icon/pdf.gif"></a>'
            '<a href="warehouse/ORCA/d.pdf#">'
            '<img src="images_icon/pdf.gif"></a></td></tr>'
            "</tbody></table>"
        )
        self.assertEqual(list_proceedings_pdfs(page), [])

    def test_empty_page(self):
        self.assertEqual(list_proceedings_pdfs(""), [])

    def test_non_str_input(self):
        with self.assertRaises(ValueError):
            list_proceedings_pdfs(None)
        with self.assertRaises(ValueError):
            list_proceedings_pdfs(b"x")


if __name__ == "__main__":
    unittest.main()
