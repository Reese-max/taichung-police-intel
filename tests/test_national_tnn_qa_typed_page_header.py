"""Meeting-type running heads must not become Tainan police answers."""
import copy
import hashlib
import json
import unittest
from unittest.mock import Mock, patch

from national.adapters.tnn_qa import TnnQaAdapter, qa_source
from national.loader import load
from national.store import ROOT, SqliteStore, sql_value
from national.tnn_qa import (is_page_furniture_answer, proceedings_qa_records,
                             strip_page_furniture)

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
PDF_URL = "https://www.tncc.gov.tw/warehouse/ORCA/r6.pdf"
QUESTION = "陳議員小明：請問警察局，如何改善警力配置與勤務安排？"
ANSWERER = "警察局林局長大華："
ANSWER = "我們將增加警力配置，並持續改善各分局勤務安排。"
HEADERS = (
    "第4屆第7次定期會市政總質詢 866",
    "第4屆第7次定期會發言紀錄 3178",
    "第 3 屆第 3 次定期會市政府業務報告及質詢 1768",
)
LIST_PAGE = """<html><body><table><tbody>
<tr><td>2026/6/30</td><td>臺南市議會第4屆第6次定期會議事錄</td>
<td><a href="warehouse/ORCA/r6.pdf"><img src="images_icon/pdf.gif"></a></td></tr>
</tbody></table></body></html>"""


class TypedPageHeaderTests(unittest.TestCase):
    def test_strips_examples_and_all_labels_with_page_on_either_side(self):
        for header in HEADERS:
            with self.subTest(header=header):
                self.assertEqual(strip_page_furniture(header), "")
                self.assertTrue(is_page_furniture_answer(header))
        for label in ("市政總質詢", "發言紀錄", "發言記錄", "市政府業務報告及質詢",
                      "業務報告及質詢", "業務報告", "業務質詢", "施政報告及質詢",
                      "施政報告", "議案審議"):
            for line in ("第4屆第7次定期會" + label + " 55",
                         "55 第4屆第7次定期會" + label):
                with self.subTest(line=line):
                    self.assertEqual(strip_page_furniture(" ".join(line)), "")
                    self.assertEqual(strip_page_furniture(line.replace(" 55", "").removeprefix("55 ")),
                                     "第4屆第7次定期會" + label)
        for line in ("第4屆第7次定期會市政總質詢",
                     "我在第4屆第7次定期會市政總質詢 866 頁說過"):
            self.assertEqual(strip_page_furniture(line), line)
        self.assertFalse(is_page_furniture_answer(ANSWER))

    def test_header_only_answer_and_following_page_answer(self):
        for header in HEADERS:
            with self.subTest(header=header):
                page = "\n".join((QUESTION, ANSWERER, header))
                self.assertEqual(proceedings_qa_records([page], PDF_URL), [])
                records = proceedings_qa_records([page, ANSWER], PDF_URL)
                self.assertEqual(len(records), 1)
                self.assertEqual(records[0]["outcome"], ANSWER)

    def test_unlisted_header_is_guarded_without_changing_other_ids(self):
        header = "第4屆第7次定期會專案報告 55"
        page = "\n".join((QUESTION, ANSWERER, header))
        self.assertEqual(proceedings_qa_records([page], PDF_URL), [])
        real_page = "\n".join(("王議員大明：請問警力不足要如何改善？", ANSWERER + ANSWER))
        expected = proceedings_qa_records([real_page], PDF_URL)
        actual = proceedings_qa_records([page + "\n" + real_page], PDF_URL)
        self.assertEqual(len(actual), 1)
        self.assertTrue(expected[0]["external_id"].endswith(":1:0"))
        self.assertTrue(actual[0]["external_id"].endswith(":1:2"))
        self.assertEqual(actual[0]["outcome"], ANSWER)

    def test_load_deletes_stored_header_when_same_page_is_read(self):
        store = SqliteStore(":memory:")
        self.addCleanup(store.close)
        store.apply_schema()
        source = qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TNN"]))
        source_id = source["national_source_id"]
        external_id = "tnn-qa:" + hashlib.sha256(PDF_URL.encode("utf-8")).hexdigest() + ":1:0"
        store.execute_batch(
            "INSERT INTO sources (source_id,provider,official_authority,jurisdiction,runner,"
            "rights_class,license,robots_status,registry_sha256,updated_at) VALUES ("
            + sql_value(source_id) + ",'p','a','j','r','c','l','s','h','t');\n"
            "INSERT INTO records (source_id,kind,external_id,title,official_url,fetched_at,"
            "content_sha256,rights_class,outcome) VALUES (" + sql_value(source_id)
            + ",'council_qa'," + sql_value(external_id)
            + ",'t','https://www.tncc.gov.tw/pdf/x','f','h','c',"
            + sql_value(HEADERS[0]) + ");")
        adapter = TnnQaAdapter(source, session=Mock(headers={}),
                               stored_outcomes=store.stored_outcomes(source_id))

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if output_file is not None:
                output_file.write(b"%PDF-1")
            return Mock(content=LIST_PAGE.encode("utf-8"))

        page = "\n".join((QUESTION, ANSWERER, HEADERS[0],
                          "王議員大明：請問警力不足要如何改善？", ANSWERER + ANSWER))
        with patch.object(adapter, "response", side_effect=respond), \
                patch("tempfile.tempdir", str(ROOT)), \
                patch("national.adapters.tnn_qa.pdf_pages", return_value=[page]):
            result = load(store, source, adapter, runner=source["runner"])
        self.assertEqual(result["status"], "OK", result)
        self.assertEqual(result["deleted"], 1)
        self.assertNotIn(external_id, store.external_ids(source_id))
        self.assertEqual(result["fetched"], 1)


if __name__ == "__main__":
    unittest.main()
