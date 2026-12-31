"""Taoyuan mid=44 session-volume police Q&A (2022-2024): listing, parsing, daily rotation."""
import contextlib
import copy
import hashlib
import importlib.util
import io
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch

import requests

from national.adapters.tao_qa import (
    TaoQaAdapter, qa_source, volume_list_url)
from national.adapters.tao_catalog import MEETING_URL
from national.store import ROOT
from national.tao_qa import (
    VOLUME_SESSIONS, list_session_volumes, volume_qa_records)

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

VOL28_URL = ("https://www.tycc.gov.tw/upload/44/"
             "%E5%A3%B9%E3%80%81%E7%AC%AC2%E5%B1%86%E7%AC%AC8%E6%AC%A1"
             "%E5%AE%9A%E6%9C%9F%E6%9C%83.pdf")
VOL31_URL = ("https://www.tycc.gov.tw/upload/44/"
             "2024022314151093909%E5%A3%B9%E3%80%81%E7%AC%AC3%E5%B1%86"
             "%E7%AC%AC1%E6%AC%A1%E5%AE%9A%E6%9C%9F%E6%9C%83.pdf")

LIST_PAGE = ("<html><body>"
    '<a href="/upload/44/壹、第2屆第8次定期會.pdf">壹、第2屆第8次定期會</a>'
    '<a href="/upload/44/2024022314151093909壹、第3屆第1次定期會.pdf">壹、第3屆第1次定期會</a>'
    '<a href="/upload/44/貳、第3屆第1-3次臨時會.pdf">貳、臨時會</a>'
    '<a href="/upload/44/壹、第3屆第8次定期會.pdf">壹、第3屆第8次定期會</a>'
    '<a href="/upload/44/壹、第2屆第8次定期會.pdf">duplicate</a>'
    '<a href="/upload/41/壹、第2屆第8次定期會.pdf">mid=41 folder</a>'
    '<a href="https://example.com/upload/44/壹、第3屆第2次定期會.pdf">other host</a>'
    '<a href="/upload/44/參、附錄.pdf">參、附錄</a>'
    "</body></html>")

ALL_FIVE_PAGE = ("<html><body>" + "".join(
    f'<a href="/upload/44/壹、第{t}屆第{s}次定期會.pdf">v</a>'
    for t, s in sorted(VOLUME_SESSIONS)) + "</body></html>")

VOLUME_URL = VOL31_URL
VOLUME_PAGES = [
    ("．1．\n"
     "本冊內容提到112年4月1日只是敘述用的日期，不是會議日期標題。\n"
     "（一）警察局（108年5月3日）\n"
     "王議員小明問：請說明交通事故防制成效如何？\n"
     "陳交通局長答：本市已推動路口改善並加強執法供參考。\n"
     "陳議員大雄問：請問警察局查緝毒品販售的成效如何？\n"
     "許警察局長答：本局今年加強交通違規取締與酒測勤務。\n"
     "（三）警察局（112年5月3日）\n"),
    ("．2．\n"
     "李議員小華問：請說明詐欺案件查緝成效及防制作為如何？\n"
     "許警察局長答：本局今年已查獲詐欺集團多起並向上溯源\n"),
    ("．3．\n"
     "持續偵辦中。\n"
     "張議員淑芬問：請問警察局如何加強校園周邊巡邏勤務？\n"
     "（五）警察局（112年5月5日）\n"
     "黃議員美玲問：請說明治安維護及加強巡邏的作為為何？\n"
     "許警察局長答：本局已增強巡邏密度並精進勤務配置。\n"),
]

FIRST_PAGE = ("<html><body>"
    '<a href="/upload/41/2026100110000000000市政總質詢第1次.pdf">市政總質詢</a>'
    '<a href="/upload/41/2026100210000000000警察局工作報告及說明.pdf">工作報告</a>'
    "</body></html>")

OLDER_PAGE = ("<html><body>"
    '<a href="/upload/41/2024110110000000000市政總質詢第3次.pdf">市政總質詢</a>'
    "</body></html>")

TEXT = ("第37次會議：市政總質詢（115 年 9 月 30 日）\n"
        "王議員小明問：請說明交通違規取締。\n"
        "李警察局長答：本局已加強取締並調整勤務配置供參考。\n")

DAYS = [date(2026, 12, 9), date(2026, 12, 10)]


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TAO"]))


class ListSessionVolumesTests(unittest.TestCase):
    def test_keeps_wanted_volumes_only(self):
        items = list_session_volumes(LIST_PAGE)
        self.assertEqual(
            [item["url"] for item in items], [VOL28_URL, VOL31_URL])
        self.assertEqual(
            [(item["term"], item["session"]) for item in items],
            [(2, 8), (3, 1)])
        for item in items:
            self.assertNotIn(" ", item["url"])
            self.assertTrue(all(ord(ch) < 128 for ch in item["url"]))
        self.assertEqual(items[0]["title"], "壹、第2屆第8次定期會")
        self.assertEqual(items[1]["title"], "壹、第3屆第1次定期會")

    def test_non_str_raises(self):
        with self.assertRaises(ValueError):
            list_session_volumes(None)


class VolumeQaRecordsTests(unittest.TestCase):
    def parse(self, **kwargs):
        return volume_qa_records(VOLUME_PAGES, VOLUME_URL, 3, 1, **kwargs)

    def test_validation(self):
        with self.assertRaises(ValueError):
            volume_qa_records("not a list", VOLUME_URL, 3, 1)
        with self.assertRaises(ValueError):
            volume_qa_records([b"bytes"], VOLUME_URL, 3, 1)
        with self.assertRaises(ValueError):
            volume_qa_records(VOLUME_PAGES,
                              "https://www.tycc.gov.tw/upload/41/x.pdf", 3, 1)
        with self.assertRaises(ValueError):
            volume_qa_records(VOLUME_PAGES, VOLUME_URL, 3, 8)

    def test_records_per_section(self):
        records = self.parse()
        self.assertEqual(len(records), 3)
        by_proposer = {record["proposer"]: record for record in records}
        for record in records:
            self.assertEqual(record["kind"], "council_qa")
            self.assertEqual(record["case_number"], "議事錄 第3屆第1次定期會")
            self.assertTrue(record["external_id"].startswith("tao-vol-qa:"))
            self.assertTrue(record["title"].startswith(
                record["proposer"] + "議員問警察局："))
        chen = by_proposer["陳大雄"]
        self.assertIsNone(chen["event_date"])
        self.assertIsNone(chen["outcome"])
        self.assertEqual(chen["authority"], "警察局")
        self.assertTrue(chen["official_url"].endswith("#page=1"))
        lee = by_proposer["李小華"]
        self.assertEqual(lee["event_date"], "2023-05-03")
        self.assertEqual(lee["authority"], "許警察局長")
        self.assertTrue(lee["official_url"].endswith("#page=2"))
        self.assertIn("向上溯源持續偵辦中", lee["outcome"])
        self.assertLessEqual(len(lee["outcome"]), 120)
        huang = by_proposer["黃美玲"]
        self.assertEqual(huang["event_date"], "2023-05-05")
        self.assertTrue(huang["official_url"].endswith("#page=3"))
        self.assertLessEqual(len(huang["outcome"]), 120)
        # 交通局's answer is not stored, and the unanswered question before
        # the second heading never pairs with the police reply after it.
        self.assertNotIn("王小明", by_proposer)
        self.assertNotIn("張淑芬", by_proposer)
        ids = [record["external_id"] for record in records]
        self.assertEqual(len(set(ids)), len(ids))
        self.assertEqual(ids, [r["external_id"] for r in self.parse()])

    def test_retracted_collects_unused_question_markers(self):
        retracted = []
        records = self.parse(retracted=retracted)
        used = {record["external_id"] for record in records}
        self.assertTrue(retracted)
        self.assertTrue(all(
            external_id.startswith("tao-vol-qa:") and
            external_id not in used for external_id in retracted))


class TaoQaVolumeAdapterTests(unittest.TestCase):
    def adapter(self, list_page=LIST_PAGE, fail_volume=False, **kwargs):
        source = derived_source()
        adapter = TaoQaAdapter(source, session=Mock(headers={}), **kwargs)

        def respond(url, max_bytes=None):
            if url == MEETING_URL:
                return Mock(content=FIRST_PAGE.encode("utf-8"))
            if "mid=44" in url:
                return Mock(content=list_page.encode("utf-8"))
            if (url.startswith("https://www.tycc.gov.tw/upload/44/")
                    and fail_volume):
                raise requests.RequestException("boom")
            if url.startswith(
                    "https://www.tycc.gov.tw/TC/meeting.aspx?pn="):
                return Mock(content=OLDER_PAGE.encode("utf-8"))
            return Mock(content=b"%PDF")

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    @staticmethod
    def requested(mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def fetch(self, source, adapter, pages=VOLUME_PAGES):
        with patch("national.adapters.tao_qa.pdf_text",
                   return_value=TEXT), \
                patch("national.adapters.tao_qa.pdf_pages",
                      return_value=pages):
            return adapter.fetch(source, None)

    def test_volumes_must_be_bool(self):
        with self.assertRaises(ValueError):
            TaoQaAdapter(derived_source(), session=Mock(headers={}),
                         volumes="yes")

    def test_volume_list_url(self):
        self.assertEqual(
            volume_list_url(2),
            "https://www.tycc.gov.tw/TC/file.aspx?pn=2&mid=44&cid=&cchk=")
        for bad in (0, True, "2"):
            with self.assertRaises(ValueError):
                volume_list_url(bad)

    def test_one_volume_pdf_per_run_and_daily_rotation(self):
        downloaded = []
        for day in DAYS:
            source, adapter, mock_response = self.adapter(
                volumes=True, today=day)
            records, _ = self.fetch(source, adapter)
            volume_pdfs = [url for url in self.requested(mock_response)
                           if url.startswith(
                               "https://www.tycc.gov.tw/upload/44/")
                           and url.endswith(".pdf")]
            self.assertEqual(len(volume_pdfs), 1)
            downloaded.append(volume_pdfs[0])
            self.assertTrue(any(
                record["external_id"].startswith("tao-vol-qa:")
                for record in records))
        self.assertNotEqual(downloaded[0], downloaded[1])

    def test_stops_listing_once_all_sessions_found(self):
        source, adapter, mock_response = self.adapter(
            list_page=ALL_FIVE_PAGE, volumes=True, today=DAYS[0])
        self.fetch(source, adapter)
        requested = self.requested(mock_response)
        self.assertIn(volume_list_url(1), requested)
        self.assertNotIn(volume_list_url(2), requested)

    def test_volumes_false_requests_no_mid44(self):
        source, adapter, mock_response = self.adapter(today=DAYS[0])
        self.fetch(source, adapter)
        self.assertFalse(any(
            "mid=44" in url for url in self.requested(mock_response)))

    def test_failed_volume_download_keeps_other_records(self):
        source, adapter, _ = self.adapter(
            volumes=True, fail_volume=True, today=DAYS[0])
        records, _ = self.fetch(source, adapter)
        self.assertTrue(records)
        self.assertFalse(any(
            record["external_id"].startswith("tao-vol-qa:")
            for record in records))
        self.assertTrue(any(
            warning.startswith("TAO QA volume")
            for warning in adapter.warnings))

    def _downloaded_volume(self, day):
        items = sorted(list_session_volumes(LIST_PAGE),
                       key=lambda item: (item["term"], item["session"]))
        return items[day.toordinal() % len(items)]

    def test_stale_volume_ids_retracted(self):
        day = DAYS[0]
        item = self._downloaded_volume(day)
        prefix = "tao-vol-qa:" + hashlib.sha256(
            item["url"].encode("utf-8")).hexdigest() + ":"
        source, adapter, _ = self.adapter(
            volumes=True, today=day,
            stored_outcomes=[(prefix + "999", "")])
        self.fetch(source, adapter)
        self.assertIn(prefix + "999", adapter.retracted_ids)

    def test_retract_guard_when_parse_loses_too_many(self):
        day = DAYS[0]
        item = self._downloaded_volume(day)
        prefix = "tao-vol-qa:" + hashlib.sha256(
            item["url"].encode("utf-8")).hexdigest() + ":"
        # prefix+"0" and prefix+"6" are question-marker positions the
        # parser itself flags as unused on this fixture; a refused re-read
        # must withdraw them no more than the plain stale-row diff.
        stored = ([(prefix + "0", ""), (prefix + "6", "")]
                  + [(prefix + str(n), "") for n in range(100, 108)])
        source, adapter, _ = self.adapter(
            volumes=True, today=day, stored_outcomes=stored)
        self.fetch(source, adapter)
        self.assertFalse(any(
            external_id in adapter.retracted_ids
            for external_id, _ in stored))

    def test_retract_guard_when_parse_finds_no_records(self):
        day = DAYS[0]
        item = self._downloaded_volume(day)
        prefix = "tao-vol-qa:" + hashlib.sha256(
            item["url"].encode("utf-8")).hexdigest() + ":"
        # The re-read yields no record but still flags question marker 0
        # as unused; an empty parse withdraws nothing, stored or pending.
        pages = ["王議員小明問：請問警察局如何加強巡邏勤務？\n"
                 "陳交通局長答：本市已推動路口改善並加強執法供參考。"]
        stored = [(prefix + "0", ""), (prefix + "9", "")]
        source, adapter, _ = self.adapter(
            volumes=True, today=day, stored_outcomes=stored)
        self.fetch(source, adapter, pages=pages)
        self.assertFalse(any(
            external_id in adapter.retracted_ids
            for external_id, _ in stored))

    def test_pending_withdrawals_committed_on_accepted_reread(self):
        day = DAYS[0]
        item = self._downloaded_volume(day)
        prefix = "tao-vol-qa:" + hashlib.sha256(
            item["url"].encode("utf-8")).hexdigest() + ":"
        # Stored prefix+"0" is an unused question marker: it enters
        # retracted_ids once when the guard accepts the re-read.
        stored = [(prefix + "0", "")]
        source, adapter, _ = self.adapter(
            volumes=True, today=day, stored_outcomes=stored)
        self.fetch(source, adapter)
        self.assertEqual(
            adapter.retracted_ids.count(prefix + "0"), 1)

    MISMATCH_TITLE = "王議員問警察局：請說明詐欺案件查緝成效"
    MISMATCH_OUTCOME = "本局持續加強毒品查緝與掃蕩工作"

    def _produced_volume_id(self, item):
        found = volume_qa_records(
            VOLUME_PAGES, item["url"], item["term"], item["session"])
        return sorted(record["external_id"] for record in found)[0]

    def test_mismatched_stored_volume_row_withdrawn_on_accepted_reread(self):
        # A stored tao-vol-qa row the re-read still produces — so the
        # stale-row diff never flags it — is withdrawn through the
        # stored-mismatch check once the guard accepts the re-read.
        day = DAYS[0]
        item = self._downloaded_volume(day)
        vol_id = self._produced_volume_id(item)
        source, adapter, _ = self.adapter(
            volumes=True, today=day,
            stored_outcomes=[(vol_id, self.MISMATCH_OUTCOME)],
            stored_titles={vol_id: self.MISMATCH_TITLE})
        self.fetch(source, adapter)
        self.assertIn(vol_id, adapter.retracted_ids)

    def test_mismatched_stored_volume_row_respects_refused_reread(self):
        # Same stored row, but the re-read loses more than half of the
        # stored rows: the guard refuses and no tao-vol-qa id is
        # withdrawn, not even through the stored-mismatch check.
        day = DAYS[0]
        item = self._downloaded_volume(day)
        prefix = "tao-vol-qa:" + hashlib.sha256(
            item["url"].encode("utf-8")).hexdigest() + ":"
        vol_id = self._produced_volume_id(item)
        stored = ([(vol_id, self.MISMATCH_OUTCOME)]
                  + [(prefix + str(n), "") for n in range(100, 107)])
        source, adapter, _ = self.adapter(
            volumes=True, today=day, stored_outcomes=stored,
            stored_titles={vol_id: self.MISMATCH_TITLE})
        self.fetch(source, adapter)
        self.assertNotIn(vol_id, adapter.retracted_ids)

    def test_mismatched_stored_volume_row_respects_empty_reread(self):
        # The re-read yields no record at all: nothing of the volume is
        # withdrawn, including a stored row the mismatch check flags.
        day = DAYS[0]
        item = self._downloaded_volume(day)
        prefix = "tao-vol-qa:" + hashlib.sha256(
            item["url"].encode("utf-8")).hexdigest() + ":"
        vol_id = prefix + "2"
        pages = ["王議員小明問：請問警察局如何加強巡邏勤務？\n"
                 "陳交通局長答：本市已推動路口改善並加強執法供參考。"]
        source, adapter, _ = self.adapter(
            volumes=True, today=day,
            stored_outcomes=[(vol_id, self.MISMATCH_OUTCOME)],
            stored_titles={vol_id: self.MISMATCH_TITLE})
        self.fetch(source, adapter, pages=pages)
        self.assertNotIn(vol_id, adapter.retracted_ids)

    def test_mismatched_stored_row_of_unread_volume_not_withdrawn(self):
        # A stored row of the other listed volume today's rotation does
        # not download: its re-read never ran, so the guard accepts
        # nothing for it either.
        day = DAYS[0]
        item = self._downloaded_volume(day)
        other = next(volume for volume in list_session_volumes(LIST_PAGE)
                     if volume["url"] != item["url"])
        other_id = ("tao-vol-qa:" + hashlib.sha256(
            other["url"].encode("utf-8")).hexdigest() + ":3")
        source, adapter, _ = self.adapter(
            volumes=True, today=day,
            stored_outcomes=[(other_id, self.MISMATCH_OUTCOME)],
            stored_titles={other_id: self.MISMATCH_TITLE})
        self.fetch(source, adapter)
        self.assertNotIn(other_id, adapter.retracted_ids)


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_tao_qa_volumes", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncTaoQaVolumesTests(unittest.TestCase):
    def setUp(self):
        self.cli = load_cli()

    def invoke(self, argv):
        constructor = Mock(return_value=Mock())
        with patch.object(self.cli, "ADAPTERS", {"tao_qa": constructor}), \
                patch.object(self.cli, "SOURCE_ADAPTERS",
                             {"N-COUNCIL-TAO-QA": "tao_qa"}), \
                patch.object(self.cli, "load", return_value={
                    "source_id": "N-COUNCIL-TAO-QA", "status": "OK",
                    "exit_code": 0, "warnings": []}), \
                patch.dict(self.cli.os.environ, {"NATIONAL_RUNNER": "xisx-pc"}), \
                patch.object(self.cli.sys, "argv", argv), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            code = self.cli.main()
        return code, constructor

    def test_daily_sync_passes_volumes(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TAO-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(constructor.call_args.kwargs.get("volumes"), True)

    def test_backfill_sync_omits_volumes(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TAO-QA", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertNotIn("volumes", constructor.call_args.kwargs)


if __name__ == "__main__":
    unittest.main()
