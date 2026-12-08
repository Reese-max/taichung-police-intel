"""Tests for parsing New Taipei written-interpellation PDF text."""
import unittest

from national.ntp_dq import police_replies

TEXT = (
    "110年7月30日劉議員哲彰書面質詢及答復\n"
    "質詢事項：請說明板橋區詐騙案件統計。\n"
    "答復內容：本局今年查獲詐騙集團12件。\n"
    "承辦局（處、會）：新北市政府警察局 刑事警察大隊\n"
    "質詢事項：請改善排水。\n"
    "答復內容：本局已完成清淤。\n"
    "承辦局（處、會）：新北市政府水利局\n"
    "質詢事項 ：請加強路口巡邏。\n"
    "答復內容：將增派警力巡守。\n"
    "承辦局(處、會)：新北市政府警察局\n"
)


class PoliceRepliesTests(unittest.TestCase):
    def test_keeps_only_police_cases_in_order(self):
        items = police_replies(TEXT)
        self.assertEqual(len(items), 2)
        self.assertEqual(items[0]["question_excerpt"], "請說明板橋區詐騙案件統計。")
        self.assertEqual(items[0]["answer_excerpt"], "本局今年查獲詐騙集團12件。")
        self.assertEqual(items[0]["agency"], "新北市政府警察局")
        self.assertEqual(items[1]["question_excerpt"], "請加強路口巡邏。")
        self.assertEqual(items[1]["answer_excerpt"], "將增派警力巡守。")
        self.assertEqual(items[1]["agency"], "新北市政府警察局")

    def test_long_question_excerpt_truncated(self):
        text = (
            "質詢事項：" + "問" * 200 + "\n"
            "答復內容：答復。\n"
            "承辦局（處、會）：新北市政府警察局\n"
        )
        items = police_replies(text)
        self.assertEqual(len(items), 1)
        self.assertEqual(len(items[0]["question_excerpt"]), 120)
        self.assertTrue(items[0]["question_excerpt"].endswith("…"))

    def test_police_case_without_answer_marker_skipped(self):
        text = (
            "質詢事項：請說明勤務規劃。\n"
            "承辦局（處、會）：新北市政府警察局\n"
        )
        self.assertEqual(police_replies(text), [])

    def test_police_case_with_empty_answer_skipped(self):
        text = (
            "質詢事項：請說明勤務規劃。\n"
            "答復內容：\n"
            "承辦局（處、會）：新北市政府警察局\n"
        )
        self.assertEqual(police_replies(text), [])

    def test_empty_and_non_str_input(self):
        self.assertEqual(police_replies(""), [])
        with self.assertRaises(ValueError):
            police_replies(None)
        with self.assertRaises(ValueError):
            police_replies(b"x")


if __name__ == "__main__":
    unittest.main()
