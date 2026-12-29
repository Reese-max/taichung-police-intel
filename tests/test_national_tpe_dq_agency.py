import hashlib
import unittest

from national.tcc_dq import dq_catalog_records, dq_qa_record, parse_dq_reply


def _reply(doc_number, body):
    return parse_dq_reply(
        "<section class='cp'><div id='htitle'>臺北市政府 "
        + doc_number
        + "函答覆</div><div class='cptable'>"
        + body
        + "</div></section>")


class ActingAgencyReplyTests(unittest.TestCase):
    def test_health_bureau_reply_is_not_police(self):
        result = _reply(
            "府授衛食藥1150159606號",
            "說明：一、復貴會115年12月16日議詢警字第11508001240號函。"
            "二、本府衛生局為維護市售食品衛生安全，每年訂有抽驗專案。")
        self.assertFalse(result["is_police"])

    def test_social_bureau_reply_with_police_point(self):
        result = _reply(
            "府授社工1150159142號",
            "說明：一、復貴會115年12月14日議詢警字第11508001210號函。"
            "二、本府社會局每週派社工訪視。"
            "三、本府警察局持續強化艋舺公園秩序維護。")
        self.assertTrue(result["is_police"])
        self.assertTrue(result["excerpt"].startswith("本府警察局持續強化"))

    def test_traffic_reply_with_police_action(self):
        result = _reply(
            "府授交管1100134196號",
            "說明：一、復貴會函。二、關於安全帽檢驗規定。"
            "三、上開標準刻由中央研商，爰本府警察局已通報各單位暫勿取締。")
        self.assertTrue(result["is_police"])
        self.assertTrue(result["excerpt"].startswith("本府警察局已通報"))

    def test_police_bureau_reply_keeps_excerpt(self):
        result = _reply(
            "府授警督1150148495號",
            "說明：一、復貴會115年12月16日議詢警字第11508001240號函。"
            "二、旨揭路口已加派警力。")
        self.assertTrue(result["is_police"])
        self.assertTrue(result["excerpt"].startswith("旨揭路口"))


class NewWindowPrefixTests(unittest.TestCase):
    TITLE = "另開視窗至:測試題目"

    def test_catalog_record_strips_prefix_but_hashes_original_title(self):
        row = {
            "title": self.TITLE,
            "is_police_dept": True,
            "date": "2026-12-30",
            "councilor": "王小明",
        }
        records = dq_catalog_records([row])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["title"], "測試題目")
        expected = "tpe-dq:" + hashlib.sha256(
            "2026-12-30|王小明|另開視窗至:測試題目".encode("utf-8")
        ).hexdigest()
        self.assertEqual(records[0]["external_id"], expected)

    def test_qa_record_strips_prefix(self):
        row = {
            "title": self.TITLE,
            "is_police_dept": True,
            "councilor": "王小明",
            "date": "2026-12-30",
            "session": "第14屆第6次定期大會",
        }
        reply = {"is_police": True, "excerpt": "旨揭路口已加派警力。"}
        record = dq_qa_record(
            row, "https://gaz.tcc.gov.tw/pdf/docReply.html?rid=42", reply)
        self.assertEqual(record["title"], "王小明議員問警察局：測試題目")


if __name__ == "__main__":
    unittest.main()
