"""Tests for New Taipei councilor names with an indigenous romanized part."""
import unittest

from national.ntp_annex import list_written_interpellation_pdfs


def _page_html(*titles):
    return "".join(
        f'<a href="/Mam/BookAnnex/202108/{index:04d}.pdf">{title}</a>'
        for index, title in enumerate(titles)
    )


class IndigenousCouncilorNameTests(unittest.TestCase):
    def setUp(self):
        self.results = {
            item["title"]: item
            for item in list_written_interpellation_pdfs(
                _page_html(
                    "110年7月28日馬議員見Lahuy．Ipin個人書面質詢及答復",
                    "8月3日馬議員見·LahuyIpin書面質詢及答復",
                    "8月3日王議員明哲個人書面質詢及答復",
                    "7月28日李議員翁月娥個人書面質詢及答復",
                    "9月1日陳議員Lahuy個人書面質詢及答復",
                    "9月2日林議員志" + "A" * 40 + "個人書面質詢及答復",
                )
            )
        }

    def test_romanized_name_with_separator_inside(self):
        item = self.results["110年7月28日馬議員見Lahuy．Ipin個人書面質詢及答復"]
        self.assertEqual(item["councilor"], "馬見Lahuy．Ipin")
        self.assertEqual(item["month_day"], "07-28")
        self.assertTrue(item["has_reply"])

    def test_romanized_name_with_separator_before(self):
        item = self.results["8月3日馬議員見·LahuyIpin書面質詢及答復"]
        self.assertEqual(item["councilor"], "馬見·LahuyIpin")

    def test_plain_cjk_names_still_match(self):
        self.assertEqual(
            self.results["8月3日王議員明哲個人書面質詢及答復"]["councilor"],
            "王明哲",
        )
        self.assertEqual(
            self.results["7月28日李議員翁月娥個人書面質詢及答復"]["councilor"],
            "李翁月娥",
        )

    def test_no_cjk_given_name(self):
        self.assertIsNone(
            self.results["9月1日陳議員Lahuy個人書面質詢及答復"]["councilor"]
        )

    def test_romanized_part_too_long(self):
        self.assertIsNone(
            self.results["9月2日林議員志" + "A" * 40 + "個人書面質詢及答復"]["councilor"]
        )


if __name__ == "__main__":
    unittest.main()
