"""Tests for dating Tainan proceedings Q&A records from 時間 lines."""
import unittest

from national.tnn_qa import meeting_date, proceedings_qa_records

URL = "https://www.tncc.gov.tw/download.asp?orcaid=TEST"

PAGES = [
    "封面\n張議員三：先問\n警察局方局長仰寧：先答並說明完整內容與數據供參考。",
    "時　間：中華民國114 年12 月03 日(三)\n李議員宗翰：詐騙？\n"
    "警察局方局長仰寧：受理 1,200 件，較去年同期增加約一成。",
    "王議員小明：警力？\n警察局方局長仰寧：會調整勤務並增加巡邏班次與警力供參考。",
    "時間：中華民國114年12月04日\n陳議員美華：再問。\n"
    "警察局方局長仰寧：會後提供完整書面資料與統計數據供參考。",
]


class MeetingDateTests(unittest.TestCase):
    def test_full_width_space_line(self):
        self.assertEqual(
            meeting_date("時　間：中華民國114 年12 月03 日(三)上午9時"),
            "2025-12-03",
        )

    def test_compact_line(self):
        self.assertEqual(
            meeting_date("時間:中華民國114年1月5日"), "2025-01-05"
        )

    def test_no_date_line(self):
        self.assertIsNone(meeting_date("無日期"))

    def test_invalid_calendar_date_ignored(self):
        self.assertIsNone(meeting_date("時間：中華民國114年2月30日"))

    def test_last_valid_match_wins(self):
        text = "時間：中華民國114年3月1日\n其他\n時間：中華民國114年3月2日"
        self.assertEqual(meeting_date(text), "2025-03-02")

    def test_non_str_rejected(self):
        with self.assertRaises(ValueError):
            meeting_date(None)


class ProceedingsQaRecordDatesTests(unittest.TestCase):
    def test_records_inherit_latest_meeting_date(self):
        records = proceedings_qa_records(PAGES, URL)
        self.assertEqual(len(records), 4)
        self.assertEqual(
            [r["event_date"] for r in records],
            [None, "2025-12-03", "2025-12-03", "2025-12-04"],
        )
        self.assertEqual(
            [r["official_url"].rsplit("#", 1)[1] for r in records],
            ["page=1", "page=2", "page=3", "page=4"],
        )

    def test_explicit_event_date_overrides_page_dates(self):
        records = proceedings_qa_records(PAGES, URL, event_date="2026-05-20")
        self.assertEqual(len(records), 4)
        for record in records:
            self.assertEqual(record["event_date"], "2026-05-20")


if __name__ == "__main__":
    unittest.main()
