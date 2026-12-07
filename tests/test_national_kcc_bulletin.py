"""Tests for listing Kaohsiung cissearch BulletinDraft transcript PDF links."""
import unittest

from national.kcc_bulletin import list_bulletin_drafts


PAGE_HTML = (
    '<a href="/Common/FileDownload.ashx?path=/Upload/Attachment/BulletinDraft/'
    '9999/&amp;filename=outside.pdf">外部連結</a>'
    "<table>"
    "<tr>"
    "<td>115/09/23</td> "
    "<td>各部門業務質詢及答復</td> "
    "<td>第4屆第8次定期大會第23次會議--警消衛環部門業務報告與質詢</td> "
    "<td>李雅靜、黃文志</td> "
    '<td><a href="/Common/FileDownload.ashx?path=/Upload/Attachment/'
    'BulletinDraft/7941/&amp;filename=a.pdf">下載</a></td>'
    "</tr>"
    "<tr>"
    "<td>115/05/02</td> "
    "<td>市政總質詢及答復</td> "
    '<td><a href="https://cissearch.kcc.gov.tw/Common/FileDownload.ashx'
    '?path=/Upload/Attachment/BulletinDraft/7000/&filename=b.pdf">下載</a></td>'
    "</tr>"
    "<tr>"
    "<td>115/06/01</td> "
    "<td>工務部門業務質詢</td> "
    '<td><a href="/Common/FileDownload.ashx?path=/Upload/Attachment/'
    'BulletinDraft/8000/&amp;filename=c.pdf">下載</a></td>'
    "</tr>"
    "<tr>"
    "<td>115/06/02</td> "
    "<td>警消衛環部門質詢</td> "
    '<td><a href="https://example.com/Common/FileDownload.ashx'
    '?path=/Upload/Attachment/BulletinDraft/1/&filename=x.pdf">下載</a></td>'
    "</tr>"
    "<tr>"
    "<td>115/09/23</td> "
    "<td>警消衛環部門業務補充質詢</td> "
    '<td><a href="/Common/FileDownload.ashx?path=/Upload/Attachment/'
    'BulletinDraft/7941/&amp;filename=a.pdf">下載</a></td>'
    "</tr>"
    "</table>"
)

ROW_A_LABEL = (
    "115/09/23 各部門業務質詢及答復 "
    "第4屆第8次定期大會第23次會議--警消衛環部門業務報告與質詢 "
    "李雅靜、黃文志 下載"
)

BAD_DATE_HTML = (
    "<table><tr>"
    "<td>115/13/40</td> "
    "<td>警消衛環部門質詢</td> "
    '<td><a href="/Common/FileDownload.ashx?path=/Upload/Attachment/'
    'BulletinDraft/8100/&amp;filename=d.pdf">下載</a></td>'
    "</tr></table>"
)

LONG_LABEL_HTML = (
    "<table><tr>"
    "<td>115/10/01</td> "
    "<td>警消衛環部門" + "很長的質詢標題" * 30 + "</td> "
    '<td><a href="/Common/FileDownload.ashx?path=/Upload/Attachment/'
    'BulletinDraft/8200/&amp;filename=e.pdf">下載</a></td>'
    "</tr></table>"
)


class ListBulletinDraftsTests(unittest.TestCase):
    def setUp(self):
        self.results = list_bulletin_drafts(PAGE_HTML)

    def test_keeps_police_rows_only(self):
        self.assertEqual(len(self.results), 2)
        self.assertEqual(
            [item["category"] for item in self.results],
            ["警消衛環", "市政總質詢"],
        )

    def test_first_row_fields(self):
        self.assertEqual(
            self.results[0],
            {
                "date": "2026-09-23",
                "category": "警消衛環",
                "label": ROW_A_LABEL,
                "url": "https://cissearch.kcc.gov.tw/Common/FileDownload.ashx"
                "?path=/Upload/Attachment/BulletinDraft/7941/&filename=a.pdf",
            },
        )
        self.assertEqual(
            set(self.results[0].keys()), {"date", "category", "label", "url"}
        )

    def test_invalid_or_missing_date_is_none(self):
        results = list_bulletin_drafts(BAD_DATE_HTML)
        self.assertEqual(len(results), 1)
        self.assertIsNone(results[0]["date"])

    def test_long_label_truncated(self):
        results = list_bulletin_drafts(LONG_LABEL_HTML)
        self.assertEqual(len(results), 1)
        self.assertEqual(len(results[0]["label"]), 120)
        self.assertTrue(results[0]["label"].endswith("…"))

    def test_empty_and_non_str(self):
        self.assertEqual(list_bulletin_drafts(""), [])
        with self.assertRaises(ValueError):
            list_bulletin_drafts(None)


if __name__ == "__main__":
    unittest.main()
