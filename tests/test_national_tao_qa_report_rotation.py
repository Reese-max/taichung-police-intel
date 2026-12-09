import copy
import json
import unittest
from datetime import date
from unittest.mock import Mock, patch

from national.adapters.tao_qa import TaoQaAdapter, qa_source
from national.adapters.tao_catalog import MEETING_URL
from national.store import ROOT

SOURCES = {s["national_source_id"]: s for s in json.loads(
    (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))["sources"]}

PREFIX = "https://www.tycc.gov.tw/upload/41/"

PAGE_10 = ("<html><body>" + "".join(
    f'<a href="/upload/41/202610{n:02d}10000000000'
    f"第{n}次會議：警察局工作報告及說明.pdf\">"
    "警察局工作報告</a>" for n in range(1, 11)) + "</body></html>")

ORDERED = [PREFIX + f"202610{n:02d}10000000000"
           f"第{n}次會議：警察局工作報告及說明.pdf"
           for n in range(10, 0, -1)]

TEXT = ("(二十)警察局（115 年 9 月 3 日）\n"
        "王議員小明問：請說明交通違規取締。\n"
        "李警察局長答：本局已加強取締並調整勤務配置。\n")

DAYS = [date(2026, 12, 9), date(2026, 12, 10)]


def derived_source():
    return qa_source(copy.deepcopy(SOURCES["N-COUNCIL-TAO"]))


class TaoQaReportRotationTests(unittest.TestCase):
    def adapter(self, backfill=False, today=None):
        source = derived_source()
        adapter = TaoQaAdapter(source, session=Mock(headers={}),
                               backfill=backfill, today=today)

        def respond(url, max_bytes=None):
            if url == MEETING_URL:
                return Mock(content=PAGE_10.encode("utf-8"))
            return Mock(content=b"%PDF")

        patcher = patch.object(adapter, "response", side_effect=respond)
        mock_response = patcher.start()
        self.addCleanup(patcher.stop)
        return source, adapter, mock_response

    @staticmethod
    def downloaded(mock_response):
        return [call.args[0] for call in mock_response.call_args_list
                if call.args[0] != MEETING_URL]

    def test_daily_rotation_windows(self):
        for day in DAYS:
            k = day.toordinal() % 2
            source, adapter, mock_response = self.adapter(today=day)
            with patch("national.adapters.tao_qa.pdf_text",
                       return_value=TEXT):
                adapter.fetch(source, None)
            window = ORDERED[4:][k * 4:(k + 1) * 4]
            self.assertEqual(self.downloaded(mock_response),
                             ORDERED[:4] + window)
            self.assertIn(
                f"TAO QA report cap reached: kept "
                f"{4 + len(window)} of 10 "
                f"(rotation window {k + 1} of 2)",
                adapter.warnings)

    def test_two_days_cover_all_reports(self):
        seen = set()
        for day in DAYS:
            source, adapter, mock_response = self.adapter(today=day)
            with patch("national.adapters.tao_qa.pdf_text",
                       return_value=TEXT):
                adapter.fetch(source, None)
            seen.update(self.downloaded(mock_response))
        self.assertEqual(seen, set(ORDERED))

    def test_backfill_unchanged(self):
        source, adapter, mock_response = self.adapter(backfill=True)
        with patch("national.adapters.tao_qa.pdf_text", return_value=TEXT):
            adapter.fetch(source, None)
        self.assertEqual(self.downloaded(mock_response), ORDERED)
        self.assertFalse(any(
            warning.startswith("TAO QA report cap reached")
            for warning in adapter.warnings))

    def test_constants(self):
        self.assertEqual(TaoQaAdapter.ROTATION_REPORTS, 4)
        self.assertEqual(TaoQaAdapter.MAX_REPORTS, 4)


if __name__ == "__main__":
    unittest.main()
