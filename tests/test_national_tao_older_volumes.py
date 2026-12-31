"""Taoyuan mid=44 older session volumes (2015-2021): listing, parsing, daily rotation."""
import contextlib
import copy
import importlib.util
import io
import json
import unittest
import zipfile
from datetime import date, timedelta
from unittest.mock import Mock, patch

import requests

from national.adapters.tao_qa import (
    TaoQaAdapter, qa_source, volume_list_url)
from national.adapters.tao_catalog import MEETING_URL
from national.store import ROOT
from national.tao_qa import (
    OLDER_VOLUME_SESSIONS, VOLUME_SESSIONS, list_session_volumes,
    volume_qa_records)

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

OLDER_LIST_PAGE = ("<html><body>"
    '<a title="壹、第2屆第3次定期會" '
    'href="/upload/44/2021102120334721257.pdf"><i>pdf</i>'
    '<p>壹、第2屆第3次定期會</p></a>'
    '<a title="壹、第一屆第2次定期會" '
    'href="/upload/44/2021102120124188839.pdf"><i>pdf</i>'
    '<p>壹、第一屆第2次定期會</p></a>'
    '<a href="/upload/44/壹、第3屆第1次定期會.pdf">壹、第3屆第1次定期會</a>'
    '<a title="貳、第2屆第10-12次臨時會" '
    'href="/upload/44/2021102120373984256.pdf"><i>pdf</i>'
    '<p>貳、第2屆第10-12次臨時會</p></a>'
    '<a title="壹、第2屆第5次定期會" '
    'href="/upload/44/2021110319201618752.zip"><i>zip</i>'
    '<p>壹、第2屆第5次定期會</p></a>'
    '<a title="壹、第1屆第5次定期會" '
    'href="https://example.com/upload/44/2021102120233241677.pdf">'
    'other host</a>'
    "</body></html>")

VOL23_URL = ("https://www.tycc.gov.tw/upload/44/2021102120334721257.pdf")
ZIP25_URL = ("https://www.tycc.gov.tw/upload/44/2021110319201618752.zip")


def _volume_link(term, session):
    """Older pages name files by timestamp and keep the volume name in the
    link title/text; recent ones carry it in the file name. 第2屆第5次
    is published only as a ZIP, matching the observed site."""
    if (term, session) == (2, 5):
        return ('<a title="壹、第2屆第5次定期會" '
                'href="/upload/44/2021110319201618752.zip">'
                '<i>zip</i><p>壹、第2屆第5次定期會</p></a>')
    if (term, session) in OLDER_VOLUME_SESSIONS:
        return (f'<a title="壹、第{term}屆第{session}次定期會" '
                f'href="/upload/44/2021102{term}{session:02d}00000000.pdf">'
                f'<i>pdf</i><p>壹、第{term}屆第{session}次定期會</p></a>')
    return (f'<a href="/upload/44/壹、第{term}屆第{session}次定期會.pdf">'
            f'壹、第{term}屆第{session}次定期會</a>')


ALL_VOLUMES_PAGE = ("<html><body>" + "".join(
    _volume_link(term, session)
    for term, session in sorted(VOLUME_SESSIONS) + sorted(OLDER_VOLUME_SESSIONS))
    + "</body></html>")

OLDER_PAGES = [
    ("．1．\n"
     "（一）警察局（109年5月6日）\n"
     "王議員小明問：請問警察局如何加強校園周邊巡邏勤務？\n"
     "許警察局長答：本局已增強校園巡邏密度並精進勤務配置。\n"),
]

ZIP25_DOCX_TEXT = (
    "（二十一）警察局（110年4月15日）\n"
    "游議員吾和問：請問警察局如何取締改裝車輛噪音？\n"
    "陳警察局長答：本局已購置測速照相設備並配合聯合稽查。\n")
ZIP25_DOC_TEXT = (
    "市政總質詢（110年5月6日）\n"
    "李議員柏坊問：請警察局說明校園周邊巡邏勤務。\n"
    "許警察局長答：本局已增強校園巡邏密度並精進勤務配置。\n")


def _docx_bytes(text):
    """A minimal .docx: the observed archive stores 質詢 as OOXML."""
    body = "".join("<w:p><w:r><w:t>" + line + "</w:t></w:r></w:p>"
                   for line in text.splitlines())
    xml = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
           '<w:document xmlns:w="http://schemas.openxmlformats.org/'
           'wordprocessingml/2006/main"><w:body>' + body
           + "</w:body></w:document>")
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("word/document.xml", xml)
    return buffer.getvalue()


def _volume_zip():
    """The observed archive form of 壹、第2屆第5次定期會: the session's
    documents packed as .docx and OLE2 .doc members instead of one PDF."""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr(
            "5.壹-五、單位質詢/21.警察局工作報告（110.04.15）.docx",
            _docx_bytes(ZIP25_DOCX_TEXT))
        archive.writestr(
            "6.壹-六、市政總質詢/36.市政總質詢(110.05.06).doc",
            ZIP25_DOC_TEXT.encode("utf-16-le"))
    return buffer.getvalue()

FIRST_PAGE = ("<html><body>"
    '<a href="/upload/41/2026100210000000000警察局工作報告及說明.pdf">工作報告</a>'
    "</body></html>")

TEXT = ("第37次會議：警察局工作報告及說明（115 年 9 月 30 日）\n"
        "王議員小明問：請說明交通違規取締。\n"
        "李警察局長答：本局已加強取締並調整勤務配置供參考。\n")

DAY0 = date(2026, 12, 9)


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TAO"]))


def _pages_for_year(year):
    roc = year - 1911
    return [f"（一）警察局（{roc}年5月6日）\n"
            "王議員小明問：請問警察局如何加強校園周邊巡邏勤務？\n"
            "許警察局長答：本局已增強校園巡邏密度並精進勤務配置。\n"]


def _picked(sessions, today):
    keys = sorted(sessions)
    return keys[today.toordinal() % len(keys)]


class OlderSessionDictTests(unittest.TestCase):
    def test_older_volume_sessions(self):
        self.assertEqual(len(OLDER_VOLUME_SESSIONS), 14)
        self.assertFalse(set(OLDER_VOLUME_SESSIONS) & set(VOLUME_SESSIONS))
        self.assertEqual(OLDER_VOLUME_SESSIONS[(2, 6)], 2021)


class OlderListSessionVolumesTests(unittest.TestCase):
    def test_default_sessions_drop_older_links(self):
        items = list_session_volumes(OLDER_LIST_PAGE)
        self.assertNotIn((2, 3), [(i["term"], i["session"]) for i in items])

    def test_older_sessions_accepted(self):
        items = list_session_volumes(OLDER_LIST_PAGE, OLDER_VOLUME_SESSIONS)
        pairs = [(item["term"], item["session"]) for item in items]
        self.assertIn((2, 3), pairs)
        self.assertIn((1, 2), pairs)
        self.assertIn((2, 5), pairs)
        self.assertNotIn((3, 1), pairs)
        urls = [item["url"] for item in items]
        self.assertIn(VOL23_URL, urls)
        self.assertIn(ZIP25_URL, urls)
        self.assertTrue(all(
            url.startswith("https://www.tycc.gov.tw/upload/44/")
            for url in urls))


class OlderVolumeQaRecordsTests(unittest.TestCase):
    def test_older_volume_records(self):
        records = volume_qa_records(
            OLDER_PAGES, VOL23_URL, 2, 3)
        self.assertEqual(len(records), 1)
        record = records[0]
        self.assertEqual(record["event_date"], "2020-05-06")
        self.assertEqual(record["case_number"], "議事錄 第2屆第3次定期會")
        self.assertEqual(record["proposer"], "王小明")
        self.assertEqual(record["authority"], "許警察局長")
        self.assertIn("#page=", record["official_url"])
        self.assertTrue(record["external_id"].startswith("tao-vol-qa:"))

    def test_zip_url_accepted(self):
        records = volume_qa_records(
            [ZIP25_DOCX_TEXT], ZIP25_URL, 2, 5)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["event_date"], "2021-04-15")
        self.assertEqual(records[0]["case_number"], "議事錄 第2屆第5次定期會")

    def test_unknown_session_raises(self):
        with self.assertRaises(ValueError):
            volume_qa_records(OLDER_PAGES, VOL23_URL, 3, 8)


class TaoQaOlderVolumesAdapterTests(unittest.TestCase):
    def adapter(self, list_page=ALL_VOLUMES_PAGE, fail_urls=(), **kwargs):
        source = derived_source()
        adapter = TaoQaAdapter(source, session=Mock(headers={}), **kwargs)

        def respond(url, max_bytes=None):
            if url == MEETING_URL:
                return Mock(content=FIRST_PAGE.encode("utf-8"))
            if "mid=44" in url:
                return Mock(content=list_page.encode("utf-8"))
            if url in fail_urls:
                raise requests.RequestException("boom")
            if url.lower().endswith(".zip"):
                return Mock(content=_volume_zip())
            return Mock(content=b"%PDF")

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    @staticmethod
    def requested(mock_response):
        return [call.args[0] for call in mock_response.call_args_list]

    def fetch(self, source, adapter, pages=None):
        pages = OLDER_PAGES if pages is None else pages
        with patch("national.adapters.tao_qa.pdf_text",
                   return_value=TEXT), \
                patch("national.adapters.tao_qa.pdf_pages",
                      return_value=pages):
            return adapter.fetch(source, None)

    @staticmethod
    def volume_urls(mock_response):
        return [url for url in TaoQaOlderVolumesAdapterTests.requested(mock_response)
                if url.startswith("https://www.tycc.gov.tw/upload/44/")
                and url.endswith((".pdf", ".zip"))]

    def test_older_volumes_must_be_bool(self):
        with self.assertRaises(ValueError):
            TaoQaAdapter(derived_source(), session=Mock(headers={}),
                         older_volumes="yes")

    def test_two_volumes_per_run(self):
        source, adapter, mock_response = self.adapter(
            volumes=True, older_volumes=True, today=DAY0)
        self.fetch(source, adapter)
        downloaded = self.volume_urls(mock_response)
        self.assertEqual(len(downloaded), 2)
        recent_key = _picked(VOLUME_SESSIONS, DAY0)
        older_key = _picked(OLDER_VOLUME_SESSIONS, DAY0)
        by_key = {(i["term"], i["session"]): i["url"]
                  for i in list_session_volumes(
                      ALL_VOLUMES_PAGE, {**VOLUME_SESSIONS,
                                       **OLDER_VOLUME_SESSIONS})}
        self.assertIn(by_key[recent_key], downloaded)
        self.assertIn(by_key[older_key], downloaded)

    def test_zip_only_session_downloads_and_parses(self):
        older_keys = sorted(OLDER_VOLUME_SESSIONS)
        index = older_keys.index((2, 5))
        today = date.fromordinal(
            DAY0.toordinal() + ((index - DAY0.toordinal()) % len(older_keys)))
        source, adapter, mock_response = self.adapter(
            volumes=True, older_volumes=True, today=today)
        records, _ = self.fetch(source, adapter)
        self.assertIn(ZIP25_URL, self.volume_urls(mock_response))
        volume_records = [r for r in records
                          if r["external_id"].startswith("tao-vol-qa:")
                          and r["case_number"] == "議事錄 第2屆第5次定期會"]
        self.assertEqual(len(volume_records), 2)
        self.assertEqual({r["event_date"] for r in volume_records},
                         {"2021-04-15", "2021-05-06"})
        self.assertTrue(all(
            r["official_url"].startswith(ZIP25_URL + "#page=")
            for r in volume_records))

    def test_fourteen_days_cover_all_older_volumes(self):
        downloaded = set()
        for offset in range(14):
            day = DAY0 + timedelta(days=offset)
            source, adapter, mock_response = self.adapter(
                volumes=True, older_volumes=True, today=day)
            self.fetch(source, adapter)
            downloaded.update(self.volume_urls(mock_response))
        by_key = {(i["term"], i["session"]): i["url"]
                  for i in list_session_volumes(
                      ALL_VOLUMES_PAGE, OLDER_VOLUME_SESSIONS)}
        self.assertEqual(set(by_key.values()), {
            url for url in downloaded if url in set(by_key.values())})
        for key in OLDER_VOLUME_SESSIONS:
            self.assertIn(by_key[key], downloaded)

    def test_missing_scheduled_older_keeps_schedule(self):
        older_key = _picked(OLDER_VOLUME_SESSIONS, DAY0)
        page = ("<html><body>" + "".join(
            _volume_link(term, session)
            for term, session in
            sorted(VOLUME_SESSIONS) + sorted(OLDER_VOLUME_SESSIONS)
            if (term, session) != older_key) + "</body></html>")
        source, adapter, mock_response = self.adapter(
            list_page=page, volumes=True, older_volumes=True, today=DAY0)
        records, _ = self.fetch(
            source, adapter,
            pages=_pages_for_year(
                VOLUME_SESSIONS[_picked(VOLUME_SESSIONS, DAY0)]))
        downloaded = self.volume_urls(mock_response)
        self.assertEqual(len(downloaded), 1)
        self.assertTrue(any(
            record["external_id"].startswith("tao-vol-qa:")
            for record in records))
        label = f"第{older_key[0]}屆第{older_key[1]}次定期會"
        self.assertTrue(any(
            label in warning for warning in adapter.warnings))

    def test_older_volumes_false_downloads_one_volume(self):
        source, adapter, mock_response = self.adapter(
            volumes=True, today=DAY0)
        self.fetch(source, adapter)
        self.assertEqual(len(self.volume_urls(mock_response)), 1)

    def test_failed_older_keeps_recent_records(self):
        older_key = _picked(OLDER_VOLUME_SESSIONS, DAY0)
        by_key = {(i["term"], i["session"]): i["url"]
                  for i in list_session_volumes(
                      ALL_VOLUMES_PAGE, {**VOLUME_SESSIONS,
                                       **OLDER_VOLUME_SESSIONS})}
        source, adapter, _ = self.adapter(
            volumes=True, older_volumes=True, today=DAY0,
            fail_urls=(by_key[older_key],))
        recent_key = _picked(VOLUME_SESSIONS, DAY0)
        records, _ = self.fetch(
            source, adapter,
            pages=_pages_for_year(VOLUME_SESSIONS[recent_key]))
        self.assertTrue(any(
            record["external_id"].startswith("tao-vol-qa:")
            for record in records))
        label = f"第{older_key[0]}屆第{older_key[1]}次定期會"
        self.assertTrue(any(
            label in warning and "download failed" in warning
            for warning in adapter.warnings))

    def test_failed_recent_keeps_older_records(self):
        recent_key = _picked(VOLUME_SESSIONS, DAY0)
        older_key = _picked(OLDER_VOLUME_SESSIONS, DAY0)
        by_key = {(i["term"], i["session"]): i["url"]
                  for i in list_session_volumes(
                      ALL_VOLUMES_PAGE, {**VOLUME_SESSIONS,
                                       **OLDER_VOLUME_SESSIONS})}
        source, adapter, _ = self.adapter(
            volumes=True, older_volumes=True, today=DAY0,
            fail_urls=(by_key[recent_key],))
        records, _ = self.fetch(
            source, adapter,
            pages=_pages_for_year(OLDER_VOLUME_SESSIONS[older_key]))
        self.assertTrue(any(
            record["external_id"].startswith("tao-vol-qa:")
            for record in records))
        label = f"第{recent_key[0]}屆第{recent_key[1]}次定期會"
        self.assertTrue(any(
            label in warning and "download failed" in warning
            for warning in adapter.warnings))


def load_cli():
    spec = importlib.util.spec_from_file_location(
        "national_sync_tao_older_volumes", ROOT / "scripts/national-sync.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NationalSyncTaoOlderVolumesTests(unittest.TestCase):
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

    def test_daily_sync_passes_older_volumes(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TAO-QA", "--dry-run"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertIs(constructor.call_args.kwargs.get("older_volumes"), True)

    def test_backfill_sync_omits_older_volumes(self):
        code, constructor = self.invoke(
            ["national-sync", "--store", "sqlite::memory:", "--source",
             "N-COUNCIL-TAO-QA", "--dry-run", "--backfill"])
        self.assertEqual(code, 0)
        constructor.assert_called_once()
        self.assertNotIn("older_volumes", constructor.call_args.kwargs)


if __name__ == "__main__":
    unittest.main()
