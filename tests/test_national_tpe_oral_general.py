import copy
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch
from urllib.parse import quote

import requests

from national.tpe_oral import meeting_label, oral_qa_records
from national.adapters.tpe_oral import (GENERAL_LIST_URL, LIST_URL,
                                        TpeOralAdapter, oral_source)
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
TPE = SOURCES["N-COUNCIL-TPE"]

SN1 = "231C3DA01AD8D4A77ACEFEA61075351A"
SN2 = "04701260E5C522D0F045D3E28226F530"
SN3 = "009C906ED83AF074283467DFDF62F995"
SN4 = "014AA528CD55037347FDC64B66619217"
OLD_SN = "22C5D276654A0E7C45332E7EE360E8DB"
NONQA_SN = "1F9FA4CD81D7A4B266DA2A97CAC22315"

QUESTION = "請問警察局行人穿越道的取締標準為何，如何認定要開單？"
ANSWER = "向議員報告，各類行人穿越道都依規定執法取締，標準一致。"


def list_page(rows):
    body = ""
    for session, category, name, date_text, sn in rows:
        body += ("<tr><td><span>" + session + "</span></td>"
                 "<td><span>" + category + "</span></td>"
                 "<td><span><a href=\"MeetingMinutesDetail.aspx"
                 "?n=13535&GrpKind=3&FileGrpKindSN=" + sn + "\">"
                 + name + "</a></span></td>"
                 "<td><span>" + date_text + "</span></td></tr>")
    return "<html><body><table>" + body + "</table></body></html>"


def detail_url(sn):
    return ("https://www.tcc.gov.tw/MeetingMinutesDetail.aspx"
            "?n=13535&GrpKind=3&FileGrpKindSN=" + sn)


def pdf_url(name):
    return ("https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx"
            "?FileName=" + quote(name + ".pdf")
            + "&FilePath=pdf/&FileGrpKind=3")


def detail_page(names):
    items = ""
    for name in names:
        items += ('<li class="pdf"><a href="https://obasfront.tcc.gov.tw'
                  '/Agenda/DownloadFile.aspx?FileName='
                  + quote(name + ".pdf")
                  + '&FilePath=pdf/&FileGrpKind=3">pdf</a></li>')
    return "<html><body><ul>" + items + "</ul></body></html>"


def police_transcript(date_line="質詢日期：中華民國 115年 8月 14日 \n",
                      answerer="警察局林局長炎田"):
    return ("警政衛生部門質詢第 13組 \n" + date_line
            + "主席(張議員志豪)： \n  大家午安，現在繼續進行質詢。 \n"
            + "許議員淑華： \n  " + QUESTION + " \n"
            + answerer + "： \n  " + ANSWER + " \n")


def general_transcript(date_line="質詢日期：中華民國 115年 10月 15日 \n"):
    return ("市政總質詢第 1組 \n" + date_line
            + "質詢對象：蔣市長萬安 \n質詢議員：徐立信 \n"
            + "主席（戴議長錫欽）： \n  繼續進行市政總質詢。 \n"
            + "徐議員立信： \n  " + QUESTION + " \n"
            + "警察局林局長炎田： \n  " + ANSWER + " \n")


class TpeOralGeneralAdapterTests(unittest.TestCase):
    def adapter(self, pages, today=None, failing=None, stored=None,
                general=True):
        source = oral_source(copy.deepcopy(TPE))
        adapter = TpeOralAdapter(
            source, session=Mock(headers={}), today=today,
            stored_outcomes=stored, general=general)
        failing = failing or set()

        def respond(url, *, max_bytes, output_file=None, **kwargs):
            if url in failing:
                raise requests.ConnectionError("refused")
            body = pages[url]
            if output_file is not None:
                output_file.write(body.encode("utf-8"))
                return Mock()
            return Mock(content=body.encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        pdf_patcher = patch(
            "national.adapters.tpe_oral.pdf_pages",
            side_effect=lambda handle: [handle.read().decode("utf-8")])
        pdf_patcher.start()
        self.addCleanup(pdf_patcher.stop)
        return source, adapter, mock_response

    def page_urls(self, mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def build_pages(self, police_rows=(), general_rows=(),
                    transcripts=None):
        """rows: (session, category, name, roc_date, sn); each row's
        detail page serves one PDF named <sn[:4]>doc-1 whose body is
        transcripts.get(sn) or the default police transcript."""
        pages = {}
        pdf_urls = {}
        for rows in (police_rows, general_rows):
            for session, category, name, date_text, sn in rows:
                pdf_name = sn[:4] + "-1"
                pages[detail_url(sn)] = detail_page([pdf_name])
                text = (transcripts or {}).get(sn, police_transcript())
                pages[pdf_url(pdf_name)] = text
                pdf_urls[sn] = pdf_url(pdf_name)
        pages[LIST_URL + "&page=1&PageSize=100"] = list_page(police_rows)
        pages[LIST_URL + "&page=2&PageSize=100"] = list_page(())
        pages[GENERAL_LIST_URL + "&page=1&PageSize=100"] = list_page(
            general_rows)
        pages[GENERAL_LIST_URL + "&page=2&PageSize=100"] = list_page(())
        return pages, pdf_urls

    def test_general_true_reads_both_lists(self):
        police_row = ("第14屆第08次定期大會", "警政衛生",
                      "警政衛生部門質詢第13組", "115/08/14", SN1)
        general_row = ("第14屆第08次定期大會", "大會",
                       "市政總質詢第1組", "115/10/15", SN2)
        pages, pdf_urls = self.build_pages(
            police_rows=[police_row], general_rows=[general_row],
            transcripts={SN2: general_transcript()})
        source, adapter, _ = self.adapter(pages)
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 2)
        by_url = {record["official_url"]: record for record in records}
        general = by_url[pdf_urls[SN2]]
        self.assertEqual(general["case_number"],
                         "第14屆第08次定期大會 市政總質詢")
        self.assertTrue(general["authority"].startswith("警察局"))
        self.assertEqual(general["proposer"], "徐立信")
        self.assertEqual(general["event_date"], "2026-10-15")
        self.assertEqual(general["official_url"], pdf_urls[SN2])
        self.assertIn("TPE oral transcripts read: 1 of 1; police Q&A: 1",
                      adapter.warnings)
        self.assertIn(
            "TPE oral general transcripts read: 1 of 1; police Q&A: 1",
            adapter.warnings)

    def test_general_false_never_requests_general_list(self):
        police_row = ("第14屆第08次定期大會", "警政衛生",
                      "警政衛生部門質詢第13組", "115/08/14", SN1)
        general_row = ("第14屆第08次定期大會", "大會",
                       "市政總質詢第1組", "115/10/15", SN2)
        pages, pdf_urls = self.build_pages(
            police_rows=[police_row], general_rows=[general_row],
            transcripts={SN2: general_transcript()})
        source, adapter, mock_response = self.adapter(pages,
                                                      general=False)
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertFalse(
            any(url.startswith(GENERAL_LIST_URL) for url in opened))
        self.assertNotIn(pdf_urls[SN2], opened)

    def test_general_list_page1_failure_keeps_police_records(self):
        police_row = ("第14屆第08次定期大會", "警政衛生",
                      "警政衛生部門質詢第13組", "115/08/14", SN1)
        pages, _ = self.build_pages(police_rows=[police_row])
        source, adapter, _ = self.adapter(
            pages, failing={GENERAL_LIST_URL + "&page=1&PageSize=100"})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 1)
        self.assertTrue(any(warning.startswith(
            "TPE oral general list page 1")
            for warning in adapter.warnings))

        source, adapter, _ = self.adapter(
            pages, failing={LIST_URL + "&page=1&PageSize=100"})
        with self.assertRaises(requests.ConnectionError):
            adapter.fetch(source, None)

    def test_general_rows_filtered(self):
        general_rows = [
            ("第14屆第08次定期大會", "大會", "市政總質詢第1組",
             "115/10/15", SN2),
            ("第14屆第08次定期大會", "大會", "第1次會議",
             "115/10/14", NONQA_SN),
            ("第14屆第08次定期大會", "大會", "市政總質詢第2組",
             "115/10/14", SN1),
            ("第13屆第08次定期大會", "大會", "市政總質詢第9組",
             "111/11/07", OLD_SN)]
        pages, pdf_urls = self.build_pages(
            police_rows=[("第14屆第08次定期大會", "警政衛生",
                          "警政衛生部門質詢第13組", "115/08/14", SN1)],
            general_rows=general_rows,
            transcripts={SN2: general_transcript()})
        source, adapter, mock_response = self.adapter(pages)
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertNotIn(detail_url(OLD_SN), opened)
        self.assertNotIn(pdf_urls[OLD_SN], opened)
        self.assertNotIn(detail_url(NONQA_SN), opened)
        # The sn already seen on the 警政衛生 list is opened once only.
        self.assertEqual(opened.count(detail_url(SN1)), 1)
        self.assertIn(pdf_urls[SN2], opened)

    def test_general_rotation_reaches_every_meeting(self):
        general_rows = [
            ("第14屆第08次定期大會", "大會", "市政總質詢第1組",
             "115/10/15", SN2),
            ("第14屆第06次定期大會", "大會", "市政總質詢第1組",
             "114/11/27", SN3),
            ("第14屆第04次定期大會", "大會", "市政總質詢第1組",
             "113/11/22", SN4)]
        pages, pdf_urls = self.build_pages(
            general_rows=general_rows,
            transcripts={sn: general_transcript() for sn in (SN2, SN3, SN4)})
        read_all = []
        for ordinal in (738000, 738001, 738002):
            source, adapter, mock_response = self.adapter(
                pages, today=date.fromordinal(ordinal))
            with patch.object(TpeOralAdapter, "GENERAL_NEWEST", 1), \
                    patch.object(TpeOralAdapter, "GENERAL_ROTATION", 1):
                adapter.fetch(source, None)
            read_all.extend(url for url in self.page_urls(mock_response)
                            if "DownloadFile" in url)
        self.assertEqual(set(read_all), set(pdf_urls.values()))

    def test_general_stale_id_retracted_and_failed_part_keeps_rows(self):
        general_row = ("第14屆第08次定期大會", "大會",
                       "市政總質詢第1組", "115/10/15", SN2)
        pages, pdf_urls = self.build_pages(
            general_rows=[general_row],
            transcripts={SN2: general_transcript()})
        stale_id = "tpe-oral:" + SN2[:4] + "-1:99"
        stored = [(stale_id, "舊答復"), ("tpe-oral:other:1", "x")]
        source, adapter, _ = self.adapter(pages, stored=stored)
        adapter.fetch(source, None)
        self.assertIn(stale_id, adapter.retracted_ids)
        self.assertNotIn("tpe-oral:other:1", adapter.retracted_ids)

        source, adapter, _ = self.adapter(
            pages, failing={pdf_urls[SN2]}, stored=stored)
        adapter.fetch(source, None)
        self.assertEqual(adapter.retracted_ids, [])

    def test_general_must_be_bool(self):
        with self.assertRaises(ValueError):
            TpeOralAdapter(oral_source(copy.deepcopy(TPE)),
                           session=Mock(headers={}), general="yes")


class TpeOralGeneralPoliceProofTests(unittest.TestCase):
    MEETING = {"date": "2026-10-15", "session": "第14屆第08次定期大會",
               "name": "市政總質詢第1組"}

    def test_mayor_and_bureau_answers_give_no_record(self):
        mayor = ("質詢日期：中華民國 115年 10月 15日 \n"
                 "徐議員立信： \n  " + QUESTION + " \n"
                 "蔣市長萬安： \n  " + ANSWER + " \n")
        bureau = ("質詢日期：中華民國 115年 10月 15日 \n"
                  "徐議員立信： \n  " + QUESTION + " \n"
                  "交通局謝局長銘鴻： \n  " + ANSWER + " \n")
        for text in (mayor, bureau):
            self.assertEqual(oral_qa_records(self.MEETING, [
                {"url": "u", "key": "k", "text": text}]), [])

    def test_bare_label_without_police_introduction_gives_no_record(self):
        text = ("質詢日期：中華民國 115年 10月 15日 \n"
                "徐議員立信： \n  " + QUESTION + " \n"
                "李局長西河： \n  " + ANSWER + " \n")
        self.assertEqual(oral_qa_records(self.MEETING, [
            {"url": "u", "key": "k", "text": text}]), [])

    def test_bare_label_introduced_in_other_part_counts(self):
        part1 = ("質詢日期：中華民國 115年 10月 15日 \n"
                 "警察局李局長西河： \n  今天列席備詢。 \n")
        part2 = ("質詢日期：中華民國 115年 10月 15日 \n"
                 "徐議員立信： \n  " + QUESTION + " \n"
                 "李局長西河： \n  " + ANSWER + " \n")
        records = oral_qa_records(self.MEETING, [
            {"url": "u1", "key": "14108市政01-1", "text": part1},
            {"url": "u2", "key": "14108市政01-2", "text": part2}])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["authority"], "警察局李局長西河")
        self.assertEqual(records[0]["case_number"],
                         "第14屆第08次定期大會 市政總質詢")


class MeetingLabelTests(unittest.TestCase):
    def test_labels(self):
        self.assertEqual(meeting_label(None), "警政衛生部門質詢")
        self.assertEqual(meeting_label(""), "警政衛生部門質詢")
        self.assertEqual(meeting_label("警政衛生部門質詢第13組"),
                         "警政衛生部門質詢")
        self.assertEqual(meeting_label("市政總質詢第1組"), "市政總質詢")
        self.assertEqual(meeting_label("市政總質詢第13-2組"), "市政總質詢")
        self.assertEqual(meeting_label("市長施政報告質詢第3組"),
                         "市長施政報告質詢")
        self.assertEqual(meeting_label("專案報告質詢第三組"),
                         "專案報告質詢")
        self.assertEqual(meeting_label("專案報告質詢 第１０組"),
                         "專案報告質詢")
        self.assertEqual(meeting_label("第3組"), "大會質詢")


if __name__ == "__main__":
    unittest.main()
