import unittest

from national.tcc_dq import parse_dq_reply


class TaipeiPoliceReplyRegressionTests(unittest.TestCase):
    def test_wanhua_reply_and_health_reply(self):
        police = ("<section class='cp'><div id='htitle'>臺北市政府府授警督1150148495號函答覆</div>"
                  "<div class='cptable'>主旨：有關貴會書面質詢：「問題」一案，復如說明，請查照。"
                  "說明：一、復貴會115年10月13日議詢警字第11508001090號函。"
                  "二、有關本府警察局（下稱警察局）萬華分局員警115年10月3日查緝妨害風化案件。"
                  "三、持續辦理。</div></section>")
        result = parse_dq_reply(police)
        self.assertTrue(result['is_police'])
        self.assertEqual(result['doc_number'], '府授警督1150148495號')
        self.assertTrue(result['excerpt'].startswith('有關本府警察局（下稱警察局）萬華分局員警'))
        health = ("<section class='cp'><div id='htitle'>府授衛健1153000001號函答覆</div>"
                  "<div class='cptable'>說明：一、衛生局辦理疫苗接種。</div></section>")
        self.assertFalse(parse_dq_reply(health)['is_police'])

    def test_agency_assignment_and_full_prefix(self):
        for text in ('請本府警察局辦理。', '請警察局辦理。', '移請警察局辦理。'):
            with self.subTest(text=text):
                html = "<section class='cp'><div class='cptable'>說明：一、" + text + "</div></section>"
                self.assertTrue(parse_dq_reply(html)['is_police'])
        html = "<div id='htitle'>警府授衛健1153000001號函答覆</div>"
        self.assertTrue(parse_dq_reply(html)['is_police'])


if __name__ == '__main__':
    unittest.main()
