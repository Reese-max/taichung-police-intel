"""Tests for the follow-up commitment snippet helper."""
import unittest

from national.followup import followup_snippet, SNIPPET_LIMIT


class SnippetLimitTests(unittest.TestCase):
    def test_default_is_120(self):
        self.assertEqual(SNIPPET_LIMIT, 120)


class FollowupSnippetTests(unittest.TestCase):
    def test_short_text_returned_compacted(self):
        self.assertEqual(
            followup_snippet("本局 會後提供\n資料"), "本局會後提供資料"
        )

    def test_no_match_returns_none(self):
        self.assertIsNone(followup_snippet("今年詐騙案件下降"))

    def test_empty_text_returns_none(self):
        self.assertIsNone(followup_snippet(""))

    def test_whitespace_only_text_returns_none(self):
        self.assertIsNone(followup_snippet("   "))

    def test_phrase_centered_in_window(self):
        snippet = followup_snippet("甲" * 200 + "會後提供" + "乙" * 200)
        self.assertEqual(
            snippet, "…" + "甲" * 57 + "會後提供" + "乙" * 57 + "…"
        )
        self.assertEqual(len(snippet), 120)

    def test_whitespace_inside_phrase_still_matches(self):
        self.assertEqual(
            followup_snippet("甲" * 200 + "會後 提\n供" + "乙" * 200),
            "…" + "甲" * 57 + "會後提供" + "乙" * 57 + "…",
        )

    def test_phrase_at_start(self):
        self.assertEqual(
            followup_snippet("會後提供" + "乙" * 300),
            "會後提供" + "乙" * 114 + "…",
        )

    def test_phrase_at_end(self):
        self.assertEqual(
            followup_snippet("甲" * 300 + "研究辦理"),
            "…" + "甲" * 114 + "研究辦理",
        )

    def test_earliest_phrase_in_text_order_wins(self):
        self.assertEqual(
            followup_snippet("甲" * 150 + "研究辦理" + "乙" * 10 + "會後提供" + "丙" * 150),
            "…" + "甲" * 57 + "研究辦理" + "乙" * 10 + "會後提供" + "丙" * 43 + "…",
        )

    def test_custom_limit(self):
        self.assertEqual(
            followup_snippet("甲" * 100 + "書面資料" + "乙" * 100, limit=30),
            "…" + "甲" * 12 + "書面資料" + "乙" * 12 + "…",
        )

    def test_default_limit_length(self):
        self.assertEqual(
            len(followup_snippet("甲" * 500 + "會後補充" + "乙" * 500)), 120
        )


class FollowupSnippetValidationTests(unittest.TestCase):
    def test_none_text(self):
        with self.assertRaises(ValueError):
            followup_snippet(None)

    def test_int_text(self):
        with self.assertRaises(ValueError):
            followup_snippet(123)

    def test_bool_limit(self):
        with self.assertRaises(ValueError):
            followup_snippet("會後提供", limit=True)

    def test_limit_below_minimum(self):
        with self.assertRaises(ValueError):
            followup_snippet("會後提供", limit=19)

    def test_str_limit(self):
        with self.assertRaises(ValueError):
            followup_snippet("會後提供", limit="120")


if __name__ == "__main__":
    unittest.main()
