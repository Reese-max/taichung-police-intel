import unittest

from national.tcc_dq import parse_dq_reply


class DocumentPrefixTests(unittest.TestCase):
    def test_preserves_beishi_police_prefix(self):
        result = parse_dq_reply("<div id='htitle'>北市警府授警督1150148495號函答覆</div>")
        self.assertEqual(result["doc_number"], "北市警府授警督1150148495號")
        self.assertTrue(result["is_police"])


if __name__ == "__main__":
    unittest.main()
