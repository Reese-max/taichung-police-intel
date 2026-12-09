import unittest

from national.tcc_dq import parse_dq_reply


class ActingAgencyTests(unittest.TestCase):
    def test_incidental_mention_and_transfer_are_not_police_replies(self):
        for text in ("衛生局參考警察局的統計資料辦理。", "移請警察局辦理。"):
            with self.subTest(text=text):
                html = f"<section class='cp'><div class='cptable'>說明：一、{text}</div></section>"
                self.assertFalse(parse_dq_reply(html)["is_police"])

    def test_police_agency_acting_and_council_letter(self):
        for text in ("由警察局辦理。", "本府警察局已完成調查。", "復貴會議詢警字第11508001090號函。"):
            with self.subTest(text=text):
                html = f"<section class='cp'><div class='cptable'>說明：一、{text}</div></section>"
                self.assertTrue(parse_dq_reply(html)["is_police"])


if __name__ == "__main__":
    unittest.main()
