"""Tests for same-directory relative DealData links and long meetcodes."""
import unittest

from national.kcc_bulletin import list_councilor_pages, list_draft_pages


class RelativeCouncilorLinkTests(unittest.TestCase):
    def test_same_directory_relative_link_resolves(self):
        self.assertEqual(
            list_councilor_pages(
                '<a href="DealData.aspx?councilorfullname='
                "%E6%9D%8E%E9%A0%86%E9%80%B2&amp;periodcode=4"
                '&amp;sessioncode=8&amp;meetingcode=23">李順進</a>'
            ),
            [
                {
                    "councilor": "李順進",
                    "url": "https://cissearch.kcc.gov.tw/system/"
                    "municipalquestion/DealData.aspx?councilorfullname="
                    "%E6%9D%8E%E9%A0%86%E9%80%B2&periodcode=4"
                    "&sessioncode=8&meetingcode=23",
                }
            ],
        )

    def test_unmatched_relative_link_skipped(self):
        self.assertEqual(
            list_councilor_pages(
                '<a href="Other.aspx?councilorfullname=abc">x</a>'
            ),
            [],
        )

    def test_absolute_foreign_link_gets_no_fallback(self):
        self.assertEqual(
            list_councilor_pages(
                '<a href="https://example.com/DealData.aspx'
                '?councilorfullname=abc">x</a>'
            ),
            [],
        )


class LongMeetcodeTests(unittest.TestCase):
    def test_32_char_hex_meetcode_accepted(self):
        self.assertEqual(
            list_draft_pages(
                '<a href="/System/BulletinDraft/Default.aspx'
                "?councilorfullname=%E6%9D%8E%E9%A0%86%E9%80%B2"
                '&amp;meetcode=4E9B0C480332068E9B0F0EE99E540AAE">譯文稿</a>'
            ),
            [
                {
                    "councilor": "李順進",
                    "meetcode": "4E9B0C480332068E9B0F0EE99E540AAE",
                    "url": "https://cissearch.kcc.gov.tw/System/"
                    "BulletinDraft/Default.aspx?councilorfullname="
                    "%E6%9D%8E%E9%A0%86%E9%80%B2&meetcode="
                    "4E9B0C480332068E9B0F0EE99E540AAE",
                }
            ],
        )

    def test_41_char_meetcode_rejected(self):
        self.assertEqual(
            list_draft_pages(
                '<a href="/System/BulletinDraft/Default.aspx?meetcode='
                + "A" * 41
                + '">x</a>'
            ),
            [],
        )


if __name__ == "__main__":
    unittest.main()
