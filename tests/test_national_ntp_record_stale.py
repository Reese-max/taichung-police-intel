"""Re-reading a New Taipei plenary transcript withdraws stored rows the new
parse no longer produces; a parse that lost over half of the transcript's
stored rows is not trusted and withdraws nothing."""
import contextlib
import copy
import importlib.util
import io
import json
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import Mock, patch

import requests

from national.adapters.ntp_record import (
    INDEX_URL,
    NtpRecordAdapter,
    record_source,
)
from national.loader import load
from national.store import ROOT, SqliteStore

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}
NWT = SOURCES["N-COUNCIL-NWT"]

BOOK = "f684b6c6-77ec-4ca5-9275-d40ba6a62825"
B3 = "0145f45c-c787-4e74-946d-78ddbd5c0a51"
G1 = "826db7db-0172-4a7d-bdc1-3666d9147960"
G3 = "ce438c80-28ef-4505-9caa-d8b811666ad4"
OTHER = "9d782890-23f7-43f6-99e8-1d1c45d42896"
REC1 = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
        "?cBookAgendaID=" + G1)
REC3 = ("https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord"
        "?cBookAgendaID=" + G3)

QUESTION = "請問警察局行人穿越道的取締標準為何，如何認定要開單？"
ANSWER = "行人穿越道，是，各類的行人穿越道都依規定執法取締。"


def index_page(books):
    links = "".join(
        '<a href="/Home/BookAgenda?cBookMdslID=' + book_id
        + '"><p class="list-group-item-text">' + label + "</p></a>"
        for book_id, label in books)
    return ('<html><body><div id="div_BookMdsl"><div class="list-group">'
            + links + "</div></div></body></html>")


def agenda_url(book_id):
    return ("https://ntpbook.ntp.gov.tw/Home/BookAgenda?cBookMdslID="
            + book_id)


def row(date, name, agenda_id, pdf=None):
    pdf_cell = ("<td><p><a href=\"" + pdf + "\">摘要紀錄</a></p></td>"
                if pdf else "<td></td>")
    return ("<tr><td>" + date + "</td><td>三</td><td></td><td>" + name
            + "</td><td></td>" + pdf_cell
            + "<td><a href=\"/Home/BookAgenda/ViewRecord?cBookAgendaID="
            + agenda_id + "\">會議紀錄</a></td><td></td></tr>")


def transcript_page(body):
    return ('<html><body><h6>第4屆第8次定期會會議紀錄</h6>'
            '<table id="table_AVRec">' + body + '</table></body></html>')


def turn(label, text):
    return ('<tr><td style="white-space: nowrap;" valign="top">' + label
            + '：</td><td data-voxel-avrecb="ParaDesc">' + text + '</td></tr>')


def base_pages():
    """One 定期會 book with one 質詢 transcript answered by 方局長仰寧."""
    return {
        INDEX_URL: index_page([(BOOK, "第4屆第8次定期會")]),
        agenda_url(BOOK): ("<html><body><table>"
                           + row("115-09-16", "市政總質詢", G1)
                           + "</table></body></html>"),
        REC1: transcript_page(
            turn("主　　　席", "宣布開議。")
            + turn("林議員國春", QUESTION)
            + turn("方局長仰寧", ANSWER)),
    }


class NtpRecordStaleTests(unittest.TestCase):
    def adapter(self, pages=None, failing=None, **kwargs):
        source = record_source(copy.deepcopy(NWT))
        adapter = NtpRecordAdapter(source, session=Mock(headers={}), **kwargs)
        failing = failing or set()

        def respond(url, *, max_bytes, output_file=None, **kw):
            if url in failing:
                raise requests.ConnectionError("refused")
            if output_file is not None:
                output_file.write(b"%PDF-1.4 fake")
                return Mock()
            return Mock(content=pages[url].encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter

    def fetch(self, pages=None, **kwargs):
        source, adapter = self.adapter(pages=pages or base_pages(), **kwargs)
        records, _ = adapter.fetch(source, None)
        return adapter, records

    def setUp(self):
        _, records = self.fetch()
        self.assertEqual(len(records), 1)
        self.current = records[0]["external_id"]

    def test_stale_positional_row_is_withdrawn(self):
        stale_id = "ntp-rec:" + G1 + ":99"
        adapter, records = self.fetch(stored_outcomes=[
            (self.current, ANSWER), (stale_id, ANSWER)])
        self.assertEqual(adapter.retracted_ids, [stale_id])
        self.assertEqual(
            [record["external_id"] for record in records], [self.current])

    def test_stale_topic_row_is_withdrawn(self):
        stale_id = "ntp-rec:" + G1 + ":99:詐騙"
        adapter, _ = self.fetch(stored_outcomes=[
            (self.current, ANSWER), (stale_id, ANSWER)])
        self.assertEqual(adapter.retracted_ids, [stale_id])

    def test_other_transcripts_and_prefixes_are_never_withdrawn(self):
        adapter, _ = self.fetch(stored_outcomes=[
            (self.current, ANSWER),
            ("ntp-rec:" + OTHER + ":99", ANSWER),
            ("txg-qa:" + G1 + ":99", ANSWER)])
        self.assertEqual(adapter.retracted_ids, [])

    def test_halved_parse_withdraws_nothing_and_warns(self):
        adapter, records = self.fetch(stored_outcomes=[
            (self.current, ANSWER),
            ("ntp-rec:" + G1 + ":98", ANSWER),
            ("ntp-rec:" + G1 + ":99", ANSWER)])
        self.assertEqual(adapter.retracted_ids, [])
        self.assertEqual(
            [record["external_id"] for record in records], [self.current])
        warnings = [warning for warning in adapter.warnings
                    if warning.startswith(
                        "NTP re-read kept stored rows: 1 found for")]
        self.assertEqual(len(warnings), 1)
        self.assertIn(REC1, warnings[0])

    def test_empty_parse_and_failed_get_withdraw_nothing(self):
        pages = base_pages()
        pages[REC1] = transcript_page(
            "<tr><td>出席</td><td>消防局局長黃德清</td></tr>"
            + turn("林議員國春", "消防車輛老舊更新的期程為何？")
            + turn("黃局長德清", "目前已編列預算分三年汰換完成，經費無虞。"))
        adapter, records = self.fetch(
            pages=pages,
            stored_outcomes=[("ntp-rec:" + G1 + ":99", ANSWER)])
        self.assertEqual(records, [])
        self.assertEqual(adapter.retracted_ids, [])

        adapter, records = self.fetch(
            failing={REC1},
            stored_outcomes=[("ntp-rec:" + G1 + ":99", ANSWER)])
        self.assertEqual(records, [])
        self.assertEqual(adapter.retracted_ids, [])
        self.assertTrue(any(
            "NTP transcript fetch failed: " + REC1 in warning
            for warning in adapter.warnings))

    def test_older_term_stale_row_is_withdrawn(self):
        pages = {
            INDEX_URL: index_page([(BOOK, "第4屆第8次定期會"),
                                   (B3, "第3屆第8次定期會")]),
            agenda_url(BOOK): ("<html><body><table>"
                               + row("115-09-16", "市政總質詢", G1)
                               + "</table></body></html>"),
            agenda_url(B3): ("<html><body><table>"
                             + row("111-08-24", "市政總質詢", G3)
                             + "</table></body></html>"),
            REC1: transcript_page(
                turn("主　　　席", "宣布開議。")
                + turn("林議員國春", QUESTION)
                + turn("方局長仰寧", ANSWER)),
            REC3: transcript_page(
                "<tr><td>出席</td><td>警察局局長黃宗仁</td></tr>"
                + turn("林議員國春", QUESTION)
                + turn("黃局長宗仁", ANSWER)),
        }
        stale_id = "ntp-rec:" + G3 + ":99"
        adapter, _ = self.fetch(
            pages=pages, today=date(2026, 12, 31), older_terms=True,
            stored_outcomes=[(stale_id, ANSWER)])
        self.assertEqual(adapter.retracted_ids, [stale_id])

    def test_second_fetch_starts_with_a_fresh_list(self):
        stale_id = "ntp-rec:" + G1 + ":99"
        source, adapter = self.adapter(
            pages=base_pages(),
            stored_outcomes=[(self.current, ANSWER), (stale_id, ANSWER)])
        adapter.fetch(source, None)
        adapter.fetch(source, None)
        self.assertEqual(adapter.retracted_ids, [stale_id])

    def test_without_stored_outcomes_nothing_is_withdrawn(self):
        adapter, records = self.fetch()
        self.assertEqual(adapter.retracted_ids, [])
        _, with_stored = self.fetch(stored_outcomes=[
            (self.current, ANSWER), ("ntp-rec:" + G1 + ":99", ANSWER)])
        self.assertEqual(records, with_stored)


class NtpRecordStaleLoadTests(unittest.TestCase):
    def setUp(self):
        self.tempdir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tempdir.cleanup)
        self.store = SqliteStore(
            str(Path(self.tempdir.name) / "records.db"))
        self.addCleanup(self.store.close)
        self.store.apply_schema()
        self.source = record_source(copy.deepcopy(NWT))
        self.pages = base_pages()

    def adapter(self, **kwargs):
        adapter = NtpRecordAdapter(
            self.source, session=Mock(headers={}), **kwargs)
        pages = self.pages

        def respond(url, *, max_bytes, output_file=None, **kw):
            if output_file is not None:
                output_file.write(b"%PDF-1.4 fake")
                return Mock()
            return Mock(content=pages[url].encode("utf-8"))

        patcher = patch.object(adapter, "response", side_effect=respond)
        patcher.start()
        self.addCleanup(patcher.stop)
        return adapter

    def test_second_load_withdraws_the_dropped_topic(self):
        self.pages[REC1] = transcript_page(
            "<tr><td>出席</td><td>警察局局長方仰寧</td></tr>"
            + turn("林議員國春", "請問警察局路口監視器的布建進度到哪裡了？")
            + turn("方局長仰寧", "今年監視器已完成八成的建置目標，明年會全部完成。")
            + turn("林議員國春", "那警察局在詐騙案件查緝上的成效如何？")
            + turn("方局長仰寧", "今年已查獲詐欺集團十五件，持續強化打詐宣導。"))
        result = load(self.store, self.source, self.adapter(),
                      runner=self.source["runner"])
        self.assertEqual(result["status"], "OK")
        self.assertEqual(
            len(self.store.external_ids("N-COUNCIL-NWT-REC")), 2)

        self.pages[REC1] = transcript_page(
            "<tr><td>出席</td><td>警察局局長方仰寧</td></tr>"
            + turn("林議員國春", "請問警察局路口監視器的布建進度到哪裡了？")
            + turn("方局長仰寧", "今年監視器已完成八成的建置目標，明年會全部完成。"))
        second, _ = self.adapter().fetch(self.source, None)
        adapter = self.adapter(
            stored_outcomes=self.store.stored_outcomes("N-COUNCIL-NWT-REC"))
        result = load(self.store, self.source, adapter,
                      runner=self.source["runner"])
        self.assertEqual(result["status"], "OK")
        self.assertEqual(
            self.store.external_ids("N-COUNCIL-NWT-REC"),
            [record["external_id"] for record in second])


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_ntp_rec_stale", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncNtpRecordStoredOutcomesTests(unittest.TestCase):
    STORED = [("ntp-rec:" + G1 + ":98:詐騙", ANSWER),
              ("ntp-rec:" + G1 + ":99", ANSWER)]

    def setUp(self):
        self.cli = load_cli()
        self.store = Mock()
        self.store.latest_run.return_value = None
        self.store.stored_outcomes.return_value = list(self.STORED)

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        runner = record_source(copy.deepcopy(NWT))["runner"]
        with patch.object(self.cli, "ADAPTERS", {"ntp_rec": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-COUNCIL-NWT-REC": "ntp_rec"}), \
                patch.object(self.cli, "check_guards",
                             return_value={"remaining_rows": 99000}), \
                patch.object(self.cli, "SqliteStore",
                             return_value=self.store), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-NWT-REC", "status": "OK",
                    "exit_code": 0, "warnings": []}), \
                patch.dict(self.cli.os.environ,
                           {"NATIONAL_RUNNER": runner}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor

    def test_daily_run_passes_stored_outcomes_not_titles(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-NWT-REC"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertEqual(constructor.call_args.kwargs["stored_outcomes"],
                         self.STORED)
        self.assertNotIn("stored_titles", constructor.call_args.kwargs)

    def test_dry_run_passes_neither(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-NWT-REC", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        kwargs = constructor.call_args.kwargs
        self.assertNotIn("stored_outcomes", kwargs)
        self.assertNotIn("stored_titles", kwargs)
        self.assertEqual(set(kwargs), {"today", "older_terms", "second_term"})

    def test_backfill_passes_neither(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-NWT-REC", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        kwargs = constructor.call_args.kwargs
        self.assertNotIn("stored_outcomes", kwargs)
        self.assertNotIn("stored_titles", kwargs)


if __name__ == "__main__":
    unittest.main()
