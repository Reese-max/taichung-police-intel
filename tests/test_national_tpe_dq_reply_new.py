import unittest

from national.tcc_dq import parse_dq_reply


class TaipeiReplyTests(unittest.TestCase):
    def test_police_reply(self):
        page = ("<section class='cp'><div id='htitle'>臺北市政府 "
                "中華民國115年10月20日府授警督1150148495號函答覆</div>"
                "<div class='cptable'>主旨：有關書面質詢一案，復如說明。"
                "說明：一、復貴會115年10月13日議詢警字第11508001090號函。"
                "二、有關本府警察局（下稱警察局）萬華分局員警115年10月3日查緝妨害風化案件。"
                "三、持續辦理。</div></section>")
        result = parse_dq_reply(page)
        self.assertTrue(result['is_police'])
        self.assertEqual(result['doc_number'], '府授警督1150148495號')
        self.assertTrue(result['excerpt'].startswith('有關本府警察局（下稱警察局）萬華分局員警'))

    def test_health_and_acting_agency(self):
        def reply(text):
            return parse_dq_reply("<section class='cp'><div id='htitle'>府授衛健1153000001號</div>"
                                  "<div class='cptable'>說明：一、" + text + "</div></section>")
        self.assertFalse(reply('衛生局辦理疫苗接種。')['is_police'])
        self.assertTrue(reply('由警察局辦理。')['is_police'])
        self.assertFalse(reply('移請警察局辦理。')['is_police'])
        self.assertFalse(reply('復貴會議詢警字第11508001090號函。')['is_police'])


if __name__ == '__main__':
    unittest.main()
