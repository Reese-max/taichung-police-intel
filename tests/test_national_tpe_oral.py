import contextlib
import copy
import importlib.util
import io
import json
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.parse import quote

import requests

from national.loader import normalize
from national.tpe_oral import (START_DATE, list_meetings, list_pdf_links,
                               oral_qa_records, oral_turns,
                               police_speaker_names, prepared_text)
from national.adapters.tpe_oral import (LIST_URL, TpeOralAdapter,
                                        oral_source)
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
TPE = SOURCES["N-COUNCIL-TPE"]

SN1 = "231C3DA01AD8D4A77ACEFEA61075351A"
SN2 = "04701260E5C522D0F045D3E28226F530"
SN3 = "009C906ED83AF074283467DFDF62F995"
SN4 = "014AA528CD55037347FDC64B66619217"
SN5 = "096CF57AB6AEF6200F292E9BAE3C8824"
SN6 = "1F9FA4CD81D7A4B266DA2A97CAC22315"
OLD_SN = "22C5D276654A0E7C45332E7EE360E8DB"

# Row markup copied from the real MeetingMinutes.aspx list page
# (probe: docs/govintel/COUNCIL_PREP_SOURCES.md 臺北口頭質詢速記錄探測結果).
LIST_PAGE = """<html><body>
<div class="meet-qry-desc">查詢結果：共<span>235</span>筆，每頁顯示<span>100</span>筆</div>
<table><thead><tr><th id="CCMS_jGridView_TH_1"><span>屆次會別</span></th>
<th id="CCMS_jGridView_TH_2"><span>類別</span></th>
<th id="CCMS_jGridView_TH_3"><span>資料名稱</span></th>
<th id="CCMS_jGridView_TH_4"><span>資料日期</span></th></tr></thead>
<tbody>
<tr>
<td class="CCMS_jGridView_td_Class_0" data-title="屆次會別" headers="CCMS_jGridView_TH_1">
<span>第14屆第08次定期大會</span>
</td>
<td class="CCMS_jGridView_td_Class_1" data-title="類別" headers="CCMS_jGridView_TH_2">
<span>警政衛生</span>
</td>
<td class="CCMS_jGridView_td_Class_2" data-title="資料名稱" headers="CCMS_jGridView_TH_3">
<span>
<a href="MeetingMinutesDetail.aspx?n=13535&GrpKind=3&FileGrpKindSN=231C3DA01AD8D4A77ACEFEA61075351A">警政衛生部門質詢第13組</a>
</span>
</td>
<td class="CCMS_jGridView_td_Class_3" data-title="資料日期" headers="CCMS_jGridView_TH_4">
<span>115/08/14</span>
</td>
</tr>
<tr>
<td><span>第14屆第06次定期大會</span></td>
<td><span>警政衛生</span></td>
<td><span><a href="MeetingMinutesDetail.aspx?n=13535&amp;GrpKind=3&amp;FileGrpKindSN=04701260E5C522D0F045D3E28226F530">警政衛生部門質詢第13組</a></span></td>
<td><span>2025/11/25</span></td>
</tr>
<tr>
<td><span>第14屆第08次定期大會</span></td>
<td><span>大會</span></td>
<td><span><a href="https://example.com/MeetingMinutesDetail.aspx?n=13535&GrpKind=3&FileGrpKindSN=009C906ED83AF074283467DFDF62F995">市政總質詢第1組</a></span></td>
<td><span>115/08/15</span></td>
</tr>
<tr>
<td><span>第14屆第08次定期大會</span></td>
<td><span>警政衛生</span></td>
<td><span><a href="MeetingMinutesDetail.aspx?n=13535&GrpKind=3&FileGrpKindSN=nothex">警政衛生部門質詢第14組</a></span></td>
<td><span>115/08/15</span></td>
</tr>
<tr>
<td><span>第14屆第08次定期大會</span></td>
<td><span>警政衛生</span></td>
<td><span><a href="MeetingMinutesDetail.aspx?n=13535&GrpKind=3&FileGrpKindSN=231c3da01ad8d4a77acefea61075351a">警政衛生部門質詢第13組</a></span></td>
<td><span>115/08/14</span></td>
</tr>
<tr>
<td><span>第14屆第08次定期大會</span></td>
<td><span>警政衛生</span></td>
<td><span><a href="MeetingMinutes.aspx?n=13535&kind=3">警政衛生部門質詢第15組</a></span></td>
<td><span>115/08/16</span></td>
</tr>
<tr>
<td><span>第14屆第08次定期大會</span></td>
<td><span>警政衛生</span></td>
<td><span><a href="MeetingMinutesDetail.aspx?n=13535&GrpKind=3&FileGrpKindSN=096CF57AB6AEF6200F292E9BAE3C8824">警政衛生部門質詢第16組</a></span></td>
<td><span>99/13/40</span></td>
</tr>
</tbody></table></body></html>"""

# File-list markup copied from the real MeetingMinutesDetail.aspx page.
DETAIL_PAGE = """<html><body>
<table><tbody>
<tr><th style="width:20%;"><span>資料類別</span></th><td><span>速記錄</span></td></tr>
<tr><th><span>屆別</span></th><td><span>第14屆第08次定期大會</span></td></tr>
<tr><th><span>類別</span></th><td><span>警政衛生</span></td></tr>
<tr><th><span>日期</span></th><td><span>115年08月14日</span></td></tr>
<tr><th><span>資料名稱</span></th><td><span>警政衛生部門質詢第13組</span></td></tr>
<tr><th><span>檔案</span></th><td><ul data-child="2">
<div class="list-text file-download-multiple mdd" data-type="0" data-child="1">
<div class="in"><div class="hd"><div class="in"><div data-index="0"><span><a title="1.14108警部門13-1" id="">1.14108警部門13-1</a></span></div></div></div>
<div class="ct"><div class="in"><ul data-index="1" data-child="2">
<li data-index="1" class="doc"><span><a href="https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=14108%e8%ad%a6%e9%83%a8%e9%96%8013-1.doc&FilePath=&FileGrpKind=3" title="[另開新視窗]14108警部門13-1.doc" id="" target="_blank" rel="noopener noreferrer">doc</a></span></li>
<li data-index="2" class="pdf"><span><a href="https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=14108%e8%ad%a6%e9%83%a8%e9%96%8013-1.pdf&FilePath=pdf/&FileGrpKind=3" title="[另開新視窗]14108警部門13-1.pdf" id="" target="_blank" rel="noopener noreferrer">pdf</a></span></li>
</ul></div></div></div>
<div class="list-text file-download-multiple mdd" data-type="0" data-child="1">
<div class="in"><div class="hd"><div class="in"><div data-index="0"><span><a title="2.14108警部門13-2" id="">2.14108警部門13-2</a></span></div></div></div>
<div class="ct"><div class="in"><ul data-index="1" data-child="2">
<li data-index="1" class="doc"><span><a href="https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=14108警部門13-2.doc&FilePath=&FileGrpKind=3">doc</a></span></li>
<li data-index="2" class="pdf"><span><a href="https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=14108警部門13-2.pdf&FilePath=pdf/&FileGrpKind=3">pdf</a></span></li>
</ul></div></div></div>
<div class="list-text file-download-multiple mdd" data-type="0" data-child="1">
<div class="in"><div class="ct"><div class="in"><ul data-index="1" data-child="2">
<li data-index="1" class="pdf"><span><a href="https://www.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=other.pdf&FilePath=pdf/&FileGrpKind=3">pdf</a></span></li>
</ul></div></div></div>
</ul></td></tr>
</tbody></table></body></html>"""

PDF_URL1 = ("https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName="
            + quote("14108警部門13-1.pdf") + "&FilePath=pdf/&FileGrpKind=3")
PDF_URL2 = ("https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName="
            + quote("14108警部門13-2.pdf") + "&FilePath=pdf/&FileGrpKind=3")

QUESTION = "請問警察局行人穿越道的取締標準為何，如何認定要開單？"
ANSWER = "向議員報告，各類行人穿越道都依規定執法取締，標準一致。"

HEADER = """警政衛生部門質詢第 13組 
質詢對象：警政衛生部門有關各單位 
質詢議員：李建昌 許淑華 簡舒培 陳賢蔚 
"""

TRANSCRIPT = (HEADER + """質詢日期：中華民國 115年 8月 14日 
――115 年 8 月 14 日――                速記：黃奕霖 
主席(張議員志豪)： 
  大家午安，現在繼續進行警政衛生部門質詢最後一天的議程，請開始。 
許議員淑華： 
  謝謝主席，""" + QUESTION + """ 
警察局林局長炎田： 
  """ + ANSWER + """ 
 2
""")

MEETING = {"date": "2026-08-14", "session": "第14屆第08次定期大會",
           "name": "警政衛生部門質詢第13組",
           "detail_urls": ["https://www.tcc.gov.tw/MeetingMinutesDetail.aspx"
                           "?n=13535&GrpKind=3&FileGrpKindSN=" + SN1]}


class TpeOralListTests(unittest.TestCase):
    def test_meetings_roc_western_amp_and_dedupe(self):
        rows = list_meetings(LIST_PAGE)
        self.assertEqual(len(rows), 3)
        first, second, third = rows
        self.assertEqual(first["sn"], SN1)
        self.assertEqual(first["session"], "第14屆第08次定期大會")
        self.assertEqual(first["name"], "警政衛生部門質詢第13組")
        self.assertEqual(first["date"], "2026-08-14")
        self.assertEqual(
            first["detail_url"],
            "https://www.tcc.gov.tw/MeetingMinutesDetail.aspx"
            "?n=13535&GrpKind=3&FileGrpKindSN=" + SN1)
        self.assertEqual(second["sn"], SN2)
        self.assertEqual(second["date"], "2025-11-25")
        self.assertIn("&GrpKind=3&", second["detail_url"])
        # impossible date gives None, not a crash.
        self.assertEqual(third["sn"], SN5)
        self.assertIsNone(third["date"])

    def test_pdf_links_doc_ignored_key_decoded(self):
        links = list_pdf_links(DETAIL_PAGE)
        self.assertEqual(len(links), 2)
        self.assertEqual(links[0]["key"], "14108警部門13-1")
        self.assertEqual(links[0]["url"], PDF_URL1)
        self.assertEqual(links[1]["key"], "14108警部門13-2")
        self.assertEqual(links[1]["url"], PDF_URL2)
        for link in links:
            self.assertNotRegex(link["url"], r"[ 一-鿿]")


class TpeOralTurnTests(unittest.TestCase):
    def test_label_variants(self):
        text = ("警察局林局長炎田： \n  向議員報告。 \n"
                "警察局文山第一分局洪分局長漢周：\n  分局會加強巡邏。\n"
                "主席(張議員志豪)： \n  請繼續。\n"
                "主席（李議員建昌）:\n  休息。\n"
                "主席：\n  繼續發言。\n"
                "許議員淑華： \n  請問警察局監視器布建進度？ \n"
                "林局長炎田：\n  今年完成八成。 \n"
                "歐陽議員小明:\n  警力配置如何？\n"
                "洪分局長漢周:\n  已增加兩組。\n")
        names = police_speaker_names([text])
        self.assertEqual(names, {"林局長炎田", "洪分局長漢周"})
        turns = oral_turns(text, names)
        keys = [turn["key"] for turn in turns]
        self.assertEqual(keys, [
            ("police", "林局長炎田"), ("police", "洪分局長漢周"),
            ("other",), ("other",), ("other",),
            ("councilor", "許淑華"), ("police", "林局長炎田"),
            ("councilor", "歐陽小明"), ("police", "洪分局長漢周")])
        self.assertEqual(turns[0]["speaker"], "警察局林局長炎田")
        self.assertEqual(turns[1]["speaker"], "警察局洪分局長漢周")
        self.assertEqual(turns[6]["speaker"], "警察局林局長炎田")

    def test_health_bureau_never_answers(self):
        text = ("質詢日期：中華民國 115年 8月 14日 \n"
                "許議員淑華： \n  請問食安把關如何，警察局有沒有配合稽查？ \n"
                "衛生局黃局長建華： \n  是，我們都有標準的流程，包含上下游溯源。 \n"
                "黃局長建華： \n  相關的影響評估與消費爭議都盡力做到。 \n")
        meeting = dict(MEETING)
        self.assertEqual(oral_qa_records(meeting, [
            {"url": PDF_URL1, "key": "14108警部門13-1", "text": text}]), [])
        names = police_speaker_names([text])
        self.assertFalse(any(turn["key"][0] == "police"
                             for turn in oral_turns(text, names)))

    def test_bare_label_from_other_part(self):
        part1 = ("質詢日期：中華民國 114年 10月 24日 \n"
                 "警察局李局長西河： \n  今天列席備詢。 \n")
        part2 = ("質詢日期：中華民國 114年 10月 24日 \n"
                 "許議員淑華： \n  請問警察局行人穿越道的取締標準為何？ \n"
                 "李局長西河： \n  各類行人穿越道都依規定執法取締，標準一致。 \n")
        records = oral_qa_records(MEETING, [
            {"url": PDF_URL1, "key": "14108警部門13-1", "text": part1},
            {"url": PDF_URL2, "key": "14108警部門13-2", "text": part2}])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["authority"], "警察局李局長西河")
        self.assertEqual(records[0]["official_url"], PDF_URL2)
        self.assertTrue(records[0]["external_id"].startswith(
            "tpe-oral:14108警部門13-2:"))

    def test_label_claimed_by_two_bureaus_not_police(self):
        text = ("質詢日期：中華民國 115年 8月 14日 \n"
                "警察局李局長西河： \n  警察局報告。 \n"
                "衛生局李局長西河： \n  衛生局報告。 \n"
                "許議員淑華： \n  請問警察局行人穿越道的取締標準為何？ \n"
                "李局長西河： \n  各類行人穿越道都依規定執法取締，標準一致。 \n")
        names = police_speaker_names([text])
        self.assertNotIn("李局長西河", names)
        records = oral_qa_records(MEETING, [
            {"url": PDF_URL1, "key": "14108警部門13-1", "text": text}])
        self.assertEqual(records, [])


class TpeOralRecordTests(unittest.TestCase):
    def test_record_fields(self):
        records = oral_qa_records(MEETING, [
            {"url": PDF_URL1, "key": "14108警部門13-1", "text": TRANSCRIPT}])
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["kind"], "council_qa")
        self.assertTrue(record["external_id"].startswith(
            "tpe-oral:14108警部門13-1:"))
        self.assertEqual(record["title"], "許淑華議員問警察局：" + QUESTION)
        self.assertEqual(record["case_number"],
                         "第14屆第08次定期大會 警政衛生部門質詢")
        self.assertEqual(record["event_date"], "2026-08-14")
        self.assertEqual(record["proposer"], "許淑華")
        self.assertEqual(record["authority"], "警察局林局長炎田")
        self.assertEqual(record["outcome"], ANSWER)
        self.assertEqual(record["official_url"], PDF_URL1)

    def test_row_date_fallback_and_no_date(self):
        text = TRANSCRIPT.replace("質詢日期：中華民國 115年 8月 14日 \n", "")
        meeting = dict(MEETING, date="2026-08-15")
        records = oral_qa_records(meeting, [
            {"url": PDF_URL1, "key": "k1", "text": text}])
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["event_date"], "2026-08-15")
        records = oral_qa_records(dict(meeting, date=None), [
            {"url": PDF_URL1, "key": "k1", "text": text}])
        self.assertEqual(records, [])

    def test_excerpt_limit_and_normalize(self):
        question = "請問警察局" + "關於行人安全的執法" * 30 + "？"
        answer = "警察局已經" + "依規定加強取締與宣導" * 30 + "。"
        text = ("質詢日期：中華民國 115年 8月 14日 \n"
                "許議員淑華： \n  " + question + " \n"
                "警察局林局長炎田： \n  " + answer + " \n")
        records = oral_qa_records(MEETING, [
            {"url": PDF_URL1, "key": "14108警部門13-1", "text": text}])
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertLessEqual(len(record["title"].split("：", 1)[-1]), 120)
        self.assertLessEqual(len(record["outcome"]), 120)
        source = oral_source(copy.deepcopy(TPE))
        for item in records:
            normalize(source, item)

    def test_page_number_lines_dropped(self):
        self.assertNotIn("12", prepared_text(" 12\n- 13 -\n第 14 頁\nX").split("X")[0])
        self.assertIn("115", prepared_text("――115 年 8 月 14 日――"))


class TpeOralAdapterTests(unittest.TestCase):
    def detail_url(self, sn):
        return ("https://www.tcc.gov.tw/MeetingMinutesDetail.aspx"
                "?n=13535&GrpKind=3&FileGrpKindSN=" + sn)

    def pdf_url(self, name):
        return ("https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx"
                "?FileName=" + quote(name + ".pdf")
                + "&FilePath=pdf/&FileGrpKind=3")

    def list_page(self, rows):
        body = ""
        for session, name, date_text, sn in rows:
            body += ("<tr><td><span>" + session + "</span></td>"
                     "<td><span>警政衛生</span></td>"
                     "<td><span><a href=\"MeetingMinutesDetail.aspx"
                     "?n=13535&GrpKind=3&FileGrpKindSN=" + sn + "\">"
                     + name + "</a></span></td>"
                     "<td><span>" + date_text + "</span></td></tr>")
        return "<html><body><table>" + body + "</table></body></html>"

    def detail_page(self, names):
        items = ""
        for name in names:
            items += ('<li class="doc"><a href="https://obasfront.tcc.gov.tw'
                      '/Agenda/DownloadFile.aspx?FileName='
                      + quote(name + ".doc")
                      + '&FilePath=&FileGrpKind=3">doc</a></li>'
                      '<li class="pdf"><a href="https://obasfront.tcc.gov.tw'
                      '/Agenda/DownloadFile.aspx?FileName='
                      + quote(name + ".pdf")
                      + '&FilePath=pdf/&FileGrpKind=3">pdf</a></li>')
        return "<html><body><ul>" + items + "</ul></body></html>"

    def transcript(self, question=QUESTION, answer=ANSWER,
                   date_line="質詢日期：中華民國 115年 8月 14日 \n"):
        return (HEADER + date_line
                + "主席(張議員志豪)： \n  大家午安，現在繼續進行質詢。 \n"
                + "許議員淑華： \n  " + question + " \n"
                + "警察局林局長炎田： \n  " + answer + " \n")

    def adapter(self, pages, today=None, failing=None, stored=None):
        source = oral_source(copy.deepcopy(TPE))
        adapter = TpeOralAdapter(
            source, session=Mock(headers={}), today=today,
            stored_outcomes=stored)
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
        pdf_patcher = patch("national.adapters.tpe_oral.pdf_pages",
                            side_effect=lambda handle: [handle.read().decode("utf-8")])
        pdf_patcher.start()
        self.addCleanup(pdf_patcher.stop)
        return source, adapter, mock_response

    def page_urls(self, mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def build_pages(self, meetings, parts_per_meeting=1):
        """meetings: [(session, name, roc_date, sn)]; one detail + N pdfs each."""
        rows = []
        pages = {}
        pdf_urls = {}
        for session, name, date_text, sn in meetings:
            rows.append((session, name, date_text, sn))
            names = ["14108警部門%s-%d" % (sn[:4], i + 1)
                     for i in range(parts_per_meeting)]
            pages[self.detail_url(sn)] = self.detail_page(names)
            for i, pdf_name in enumerate(names):
                pages[self.pdf_url(pdf_name)] = self.transcript()
                pdf_urls[sn] = self.pdf_url(pdf_name)
        pages[LIST_URL + "&page=1&PageSize=100"] = self.list_page(rows)
        pages[LIST_URL + "&page=2&PageSize=100"] = self.list_page([])
        return pages, pdf_urls

    def test_rotation_reaches_every_meeting(self):
        meetings = [("第14屆第08次定期大會", "警政衛生部門質詢第13組",
                     "115/08/14", SN1),
                    ("第14屆第06次定期大會", "警政衛生部門質詢第13組",
                     "114/11/25", SN2),
                    ("第14屆第04次定期大會", "警政衛生部門質詢第15組",
                     "113/10/24", SN3)]
        pages, pdf_urls = self.build_pages(meetings)
        read_all = []
        for ordinal in (738000, 738001, 738002):
            source, adapter, mock_response = self.adapter(
                pages, today=date.fromordinal(ordinal))
            with patch.object(TpeOralAdapter, "NEWEST", 1), \
                    patch.object(TpeOralAdapter, "ROTATION", 1):
                adapter.fetch(source, None)
            read_all.extend(url for url in self.page_urls(mock_response)
                            if "DownloadFile" in url)
        self.assertEqual(set(read_all), set(pdf_urls.values()))

    def test_rows_before_start_date_not_read(self):
        meetings = [("第14屆第08次定期大會", "警政衛生部門質詢第13組",
                     "115/08/14", SN1),
                    ("第13屆第08次定期大會", "警政衛生部門質詢第10組",
                     "111/11/07", OLD_SN),
                    ("第14屆第08次定期大會", "市政總質詢第1組",
                     "115/08/15", SN5)]
        pages, pdf_urls = self.build_pages(meetings)
        source, adapter, mock_response = self.adapter(pages)
        adapter.fetch(source, None)
        opened = self.page_urls(mock_response)
        self.assertNotIn(self.detail_url(OLD_SN), opened)
        self.assertNotIn(pdf_urls[OLD_SN], opened)
        self.assertNotIn(self.detail_url(SN5), opened)
        self.assertIn(pdf_urls[SN1], opened)

    def test_failing_pdf_warns_and_keeps_others(self):
        meetings = [("第14屆第08次定期大會", "警政衛生部門質詢第13組",
                     "115/08/14", SN1),
                    ("第14屆第06次定期大會", "警政衛生部門質詢第13組",
                     "114/11/25", SN2)]
        pages, pdf_urls = self.build_pages(meetings)
        broken = pdf_urls[SN1]
        source, adapter, _ = self.adapter(pages, failing={broken})
        records, _ = adapter.fetch(source, None)
        self.assertEqual(len(records), 1)
        self.assertTrue(any(broken in warning for warning in adapter.warnings))
        self.assertIn("TPE oral transcripts read: 1 of 2; police Q&A: 1",
                      adapter.warnings)
        self.assertEqual(adapter.base_records, 1)

    def test_first_list_page_failure_raises(self):
        source, adapter, _ = self.adapter({}, failing={
            LIST_URL + "&page=1&PageSize=100"})
        with self.assertRaises(requests.ConnectionError):
            adapter.fetch(source, None)
        with self.assertRaises(ValueError):
            adapter.fetch(source, "cursor")
        with self.assertRaises(ValueError):
            TpeOralAdapter(oral_source(copy.deepcopy(TPE)),
                           session=Mock(headers={}), today="2027-01-01")

    def test_stale_ids_retracted_and_failed_part_keeps_rows(self):
        meetings = [("第14屆第08次定期大會", "警政衛生部門質詢第13組",
                     "115/08/14", SN1)]
        pages, pdf_urls = self.build_pages(meetings, parts_per_meeting=2)
        stale_id = "tpe-oral:14108警部門%s-1:99" % SN1[:4]
        stored = [(stale_id, "舊答復"), ("tpe-oral:other:1", "x")]
        source, adapter, _ = self.adapter(pages, stored=stored)
        adapter.fetch(source, None)
        self.assertIn(stale_id, adapter.retracted_ids)
        self.assertNotIn("tpe-oral:other:1", adapter.retracted_ids)

        source, adapter, _ = self.adapter(
            pages, failing={pdf_urls[SN1]}, stored=stored)
        adapter.fetch(source, None)
        self.assertEqual(adapter.retracted_ids, [])


class NationalSyncTpeOralTests(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location(
            "national_sync_tpe_oral",
            Path(ROOT) / "scripts/national-sync.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        self.cli = module

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"tpe_oral": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-COUNCIL-TPE-ORAL": "tpe_oral"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-TPE-ORAL", "status": "OK",
                    "exit_code": 0, "warnings": []}), \
                patch.dict(self.cli.os.environ,
                           {"NATIONAL_RUNNER": TPE["runner"]}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor

    def test_oral_source_maps_to_adapter_with_only_today(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TPE-ORAL", "--dry-run"])
        self.assertEqual(code, 0)
        kwargs = constructor.call_args.kwargs
        self.assertEqual(set(kwargs), {"today", "general", "older_terms",
                                      "twelfth_term", "committee"})
        self.assertIs(type(kwargs["today"]), date)
        self.assertIs(kwargs["general"], True)
        self.assertIs(kwargs["older_terms"], True)
        self.assertIs(kwargs["twelfth_term"], True)
        self.assertIs(kwargs["committee"], True)
        self.assertNotIn("N-COUNCIL-TPE-ORAL", self.cli.PAUSED_SOURCES)
        self.assertIs(self.cli.ADAPTERS["tpe_oral"], TpeOralAdapter)


if __name__ == "__main__":
    unittest.main()
