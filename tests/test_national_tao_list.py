"""Tests for listing Taoyuan council meeting-page PDF links."""
import unittest
import urllib.parse

from national.tao_qa import list_report_pdfs


POLICE_PATH = "/upload/41/2026092314112461917第20次會議：警察局工作報告及說明.pdf"
INTERPELLATION_PATH = "/upload/41/" + urllib.parse.quote(
    "20261001093000000第24次會議：市政總質詢.pdf"
)

PAGE_HTML = (
    f'<a href="{POLICE_PATH}">警察局工作報告</a>'
    f"<a href='{INTERPELLATION_PATH}'>市政總質詢</a>"
    f'<a href="{POLICE_PATH}">duplicate</a>'
    '<a href="/upload/41/2026092300000000第20次會議：衛生局工作報告及說明.pdf">衛生局</a>'
    '<a href="/upload/40/20260923000000第3次會議：警察局議事日程.pdf">議事日程</a>'
    '<a href="https://other.example.org/upload/41/20260923警察局工作報告.pdf">外部</a>'
    '<a href="/TC/meeting.aspx?mid=41&amp;page=2">下一頁</a>'
    '<a HREF="../upload/41/20261340第9次會議：警察局工作報告及說明.PDF">舊檔</a>'
)


class ListReportPdfsTests(unittest.TestCase):
    def test_filters_and_deduplicates_links(self):
        self.assertEqual(
            list_report_pdfs(PAGE_HTML),
            [
                {
                    "title": "第20次會議：警察局工作報告及說明",
                    "kind": "police_report",
                    "uploaded_on": "2026-09-23",
                    "url": "https://www.tycc.gov.tw" + POLICE_PATH,
                },
                {
                    "title": "第24次會議：市政總質詢",
                    "kind": "general_interpellation",
                    "uploaded_on": "2026-10-01",
                    "url": "https://www.tycc.gov.tw" + INTERPELLATION_PATH,
                },
                {
                    "title": "第9次會議：警察局工作報告及說明",
                    "kind": "police_report",
                    "uploaded_on": None,
                    "url": "https://www.tycc.gov.tw/upload/41/20261340第9次會議：警察局工作報告及說明.PDF",
                },
            ],
        )

    def test_empty_page(self):
        self.assertEqual(list_report_pdfs(""), [])

    def test_non_str_input(self):
        with self.assertRaises(ValueError):
            list_report_pdfs(None)


if __name__ == "__main__":
    unittest.main()
