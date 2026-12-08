"""Tests for parsing Taipei gaz.tcc.gov.tw 書面質詢 list pages."""
import unittest

from national.tcc_dq import POLICE_LIST_URL, dq_catalog_records, list_dq_rows

PAGE = """
<ul>
<li><span class="num">1</span><span class="date">115-10-13</span><span class="dept">警政衛生</span><span class="dept">第14屆第6次定期大會</span><a href="/pdf/index/doc_viewer.html?dataIndex=1&amp;fromPage=1" title="關於萬華分局搜索…"><span class="taghover">關於萬華分局搜索…</span></a><div class="readset"><p>摘要文字</p></div><span class="starpage">徐 立信</span></li>
<li><span class="num">2</span><span class="date">115/10/12</span><span class="dept">警政衛生</span><span class="dept">第14屆第6次定期大會</span><a href="/pdf/index/doc_viewer.html?dataIndex=2&amp;fromPage=1" title="警察勤務人力配置"><span class="taghover">警察勤務人力配置</span></a><div class="readset"><p>另一則摘要</p></div><span class="starpage">王 閔生</span></li>
<li><span class="num">3</span><span class="date">115-02-30</span><span class="dept">工務</span><span class="dept">第14屆第6次定期大會</span><a href="/pdf/index/doc_viewer.html?dataIndex=3&amp;fromPage=1" title="道路養護進度"><span class="taghover">道路養護進度</span></a><div class="readset"><p>工務摘要</p></div><span class="starpage">陳 重文</span></li>
</ul>
"""


class ListDqRowsTests(unittest.TestCase):
    def test_parses_three_rows(self):
        rows = list_dq_rows(PAGE)
        self.assertEqual(len(rows), 3)
        row = rows[0]
        self.assertEqual(row["num"], 1)
        self.assertEqual(row["date"], "2026-10-13")
        self.assertEqual(row["session"], "第14屆第6次定期大會")
        self.assertTrue(row["is_police_dept"])
        self.assertEqual(row["councilor"], "徐立信")
        self.assertEqual(row["summary"], "摘要文字")
        self.assertEqual(row["title"], "關於萬華分局搜索…")
        self.assertEqual(rows[1]["date"], "2026-10-12")

    def test_third_row_invalid_date_and_not_police(self):
        rows = list_dq_rows(PAGE)
        self.assertIsNone(rows[2]["date"])
        self.assertFalse(rows[2]["is_police_dept"])

    def test_title_falls_back_to_taghover(self):
        page = (
            '<li><span class="num">9</span><span class="date">115-10-01</span>'
            '<span class="dept">警政衛生</span>'
            '<a href="/x"><span class="taghover">只有 hover 標題</span></a></li>'
        )
        rows = list_dq_rows(page)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["title"], "只有 hover 標題")

    def test_non_str_raises_and_empty_page(self):
        with self.assertRaises(ValueError):
            list_dq_rows(123)
        self.assertEqual(list_dq_rows("<html></html>"), [])


class DqCatalogRecordsTests(unittest.TestCase):
    def test_police_rows_become_records(self):
        records = dq_catalog_records(list_dq_rows(PAGE))
        self.assertEqual(len(records), 2)
        rec = records[0]
        self.assertEqual(rec["kind"], "council_written_interpellation")
        self.assertRegex(rec["external_id"], r"^tpe-dq:[0-9a-f]{64}$")
        self.assertEqual(rec["title"], "關於萬華分局搜索…")
        self.assertEqual(rec["case_number"], "書面質詢 第14屆第6次定期大會")
        self.assertEqual(rec["event_date"], "2026-10-13")
        self.assertEqual(rec["official_url"], POLICE_LIST_URL)
        self.assertEqual(rec["proposer"], "徐立信")
        self.assertNotIn("summary", rec)

    def test_title_truncated_to_120(self):
        row = {
            "num": 1,
            "date": "2026-10-13",
            "dept_text": "警政衛生",
            "session": "第14屆第6次定期大會",
            "is_police_dept": True,
            "title": "長" * 200,
            "summary": "",
            "councilor": "徐立信",
        }
        records = dq_catalog_records([row])
        self.assertEqual(len(records), 1)
        self.assertEqual(len(records[0]["title"]), 120)

    def test_duplicate_rows_keep_first(self):
        rows = list_dq_rows(PAGE)
        records = dq_catalog_records([rows[0], dict(rows[0], num=99)])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["title"], rows[0]["title"])

    def test_str_rows_raise(self):
        with self.assertRaises(ValueError):
            dq_catalog_records("abc")
        with self.assertRaises(ValueError):
            dq_catalog_records(["abc"])


if __name__ == "__main__":
    unittest.main()
