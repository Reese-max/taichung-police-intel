"""Tests for the follow-up commitment phrase detector."""
import unittest

from national.followup import FOLLOWUP_PHRASES, followup_terms, has_followup


class FollowupPhrasesTests(unittest.TestCase):
    def test_is_tuple_of_ten(self):
        self.assertIsInstance(FOLLOWUP_PHRASES, tuple)
        self.assertEqual(len(FOLLOWUP_PHRASES), 10)

    def test_no_duplicates(self):
        self.assertEqual(len(set(FOLLOWUP_PHRASES)), len(FOLLOWUP_PHRASES))

    def test_no_empty_or_whitespace_phrases(self):
        for phrase in FOLLOWUP_PHRASES:
            self.assertTrue(phrase)
            self.assertEqual(phrase, "".join(phrase.split()))


class FollowupTermsTests(unittest.TestCase):
    def test_multiple_phrases(self):
        self.assertEqual(
            followup_terms("會後提供書面資料給議員"), ["會後提供", "書面資料"]
        )

    def test_whitespace_inside_phrase(self):
        self.assertEqual(followup_terms("會後 提供\n相關數據"), ["會後提供"])

    def test_overlapping_phrases(self):
        self.assertEqual(
            followup_terms("本案送市府研究辦理"), ["送市府研究", "研究辦理"]
        )

    def test_tuple_order_not_text_order(self):
        self.assertEqual(
            followup_terms("研究辦理後再會後提供"), ["會後提供", "研究辦理"]
        )

    def test_repeated_phrase_listed_once(self):
        self.assertEqual(followup_terms("會後提供，會後提供"), ["會後提供"])

    def test_no_match(self):
        self.assertEqual(followup_terms("今年詐騙案件下降"), [])

    def test_empty_text(self):
        self.assertEqual(followup_terms(""), [])

    def test_whitespace_only_text(self):
        self.assertEqual(followup_terms("   "), [])


class HasFollowupTests(unittest.TestCase):
    def test_true(self):
        self.assertIs(has_followup("會後補充"), True)

    def test_false(self):
        self.assertIs(has_followup("加強取締"), False)


class NonStrInputTests(unittest.TestCase):
    def test_followup_terms_none(self):
        with self.assertRaises(ValueError):
            followup_terms(None)

    def test_followup_terms_int(self):
        with self.assertRaises(ValueError):
            followup_terms(123)

    def test_has_followup_none(self):
        with self.assertRaises(ValueError):
            has_followup(None)


if __name__ == "__main__":
    unittest.main()
