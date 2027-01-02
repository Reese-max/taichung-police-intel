"""Tests for the NPA dataset 13166 weekly crime ODS adapter."""
import io
import importlib.util
import zipfile
from datetime import date, timedelta
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

from national.adapters.npa_crime_weekly import (
    CRIME_SOURCE_ID, NpaCrimeWeeklyAdapter, crime_record, crime_source,
    member_name, sheet_rows, week_period, weekly_counts,
)
from national.loader import normalize

ROOT = Path(__file__).resolve().parents[1]

SOURCE = {"national_source_id": CRIME_SOURCE_ID,
          "allowed_hosts": ["https://opdadm.moi.gov.tw"],
          "robots": {"status": "HTML_NOT_ROBOTS"},
          "documented_open_api": False,
          "status": "ACTIVE",
          "min_request_interval_seconds": 1}

SUB_HEADINGS = ["發生合計", "當期發生", "補報發生", "破獲合計",
                "破當期", "破積案", "補報破獲", "破獲率"]


def cell(text="", span=1, repeat=1, value=None, covered=False):
    return {"text": text, "span": span, "repeat": repeat,
            "value": value, "covered": covered}


def category_block(name):
    return [cell(name, span=8)] + [cell(covered=True) for _ in range(7)]


def data_row(label, blocks):
    row = [cell(label)]
    for values in blocks:
        row += [cell(str(v), value=v) if isinstance(v, (int, float))
                else cell(str(v)) for v in values]
    return row


def ods(tables):
    out = ['<?xml version="1.0" encoding="UTF-8"?>'
           '<office:document-content '
           'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" '
           'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" '
           'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">'
           "<office:body><office:spreadsheet>"]
    for name, rows in tables:
        out.append('<table:table table:name="{}">'.format(name))
        for row in rows:
            out.append("<table:table-row>")
            for c in row:
                if c["covered"]:
                    out.append("<table:covered-table-cell/>")
                    continue
                attrs = ""
                if c["span"] != 1:
                    attrs += ' table:number-columns-spanned="{}"'.format(c["span"])
                if c["repeat"] != 1:
                    attrs += ' table:number-columns-repeated="{}"'.format(c["repeat"])
                if c["value"] is not None:
                    attrs += (' office:value-type="float" office:value="{}"'
                              .format(c["value"]))
                out.append("<table:table-cell{}><text:p>{}</text:p>"
                           "</table:table-cell>".format(attrs, c["text"]))
            out.append("</table:table-row>")
        out.append("</table:table>")
    out.append("</office:spreadsheet></office:body></office:document-content>")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as archive:
        archive.writestr("content.xml", "".join(out))
    return buf.getvalue()


def sheet(*category_names):
    header = [cell("")]
    for name in category_names:
        header += category_block(name)
    sub = [cell("")]
    for _ in category_names:
        sub += [cell(h) for h in SUB_HEADINGS]
    return [header, sub]


def weeks_zip(members):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as archive:
        for name, data in members:
            archive.writestr(name, data if data is not None else b"garbage")
    return buf.getvalue()


def _patch_member_method(data, raw_name, method):
    """Rewrite the compression-method field for raw_name in local and
    central headers so reading the member hits the wrong decompressor."""
    pos = 0
    while True:
        pos = data.find(b"PK\x03\x04", pos)
        if pos < 0:
            raise AssertionError("local header not found for " + repr(raw_name))
        length = int.from_bytes(data[pos + 26:pos + 28], "little")
        if data[pos + 30:pos + 30 + length] == raw_name:
            data[pos + 8:pos + 10] = method.to_bytes(2, "little")
            break
        pos += 4
    pos = 0
    while True:
        pos = data.find(b"PK\x01\x02", pos)
        if pos < 0:
            raise AssertionError("central header not found for " + repr(raw_name))
        length = int.from_bytes(data[pos + 28:pos + 30], "little")
        if data[pos + 46:pos + 46 + length] == raw_name:
            data[pos + 10:pos + 12] = method.to_bytes(2, "little")
            break
        pos += 4


def weeks_zip_damaged_member(members, damaged_name):
    """A ZIP whose damaged_name member has deflate bytes labelled as
    bzip2, so ZipFile.read raises OSError on the damaged stream."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name, data in members:
            archive.writestr(name, data)
    data = bytearray(buf.getvalue())
    _patch_member_method(data, damaged_name.encode("utf-8"), 12)
    return bytes(data)


WEEK_NAME = "115年12月21日至115年12月27日資料.ods"
TAICHUNG_VALUES = [1266, 547, 719, 962, 70, 300, 592, "12.80"]


class MemberNameTests(unittest.TestCase):
    def test_cp950_name_without_utf8_flag(self):
        info = zipfile.ZipInfo("x")
        info.filename = WEEK_NAME.encode("cp950").decode("cp437")
        info.flag_bits = 0
        self.assertEqual(member_name(info), WEEK_NAME)

    def test_flagged_name_kept(self):
        info = zipfile.ZipInfo("x")
        info.filename = WEEK_NAME
        info.flag_bits = 0x800
        self.assertEqual(member_name(info), WEEK_NAME)


class WeekPeriodTests(unittest.TestCase):
    def test_full_form(self):
        self.assertEqual(week_period(WEEK_NAME), ("2026-12-21", "2026-12-27"))

    def test_missing_second_year(self):
        self.assertEqual(week_period("115年12月21日至12月27日資料.ods"),
                         ("2026-12-21", "2026-12-27"))

    def test_fullwidth_digits(self):
        self.assertEqual(
            week_period("１１５年１２月２１日至１１５年１２月２７日資料.ods"),
            ("2026-12-21", "2026-12-27"))

    def test_week_crossing_year(self):
        self.assertEqual(week_period("115年12月28日至116年1月3日資料.ods"),
                         ("2026-12-28", "2027-01-03"))

    def test_invalid_date_and_non_ods(self):
        self.assertIsNone(week_period("115年13月40日至115年13月41日資料.ods"))
        self.assertIsNone(week_period("file.csv"))
        self.assertIsNone(week_period("115年12月28日至115年12月21日資料.ods"))


def taichung_sheet():
    rows = sheet("全般刑案", "竊盜合計")
    rows.append(data_row("總計", [[1, 1, 0, 1, 0, 0, 0, "0"],
                                [0, 0, 0, 0, 0, 0, 0, "-"]]))
    rows.append(data_row("臺中市", [TAICHUNG_VALUES,
                                  [500, 300, 200, 400, 50, 30, 20, "9.99"]]))
    return ods([("總表", []), ("20192週", rows)])


class WeeklyCountsTests(unittest.TestCase):
    def test_taichung_record_text(self):
        counts = weekly_counts(sheet_rows(taichung_sheet()))
        record = crime_record("臺中市", counts["臺中市"],
                              "2026-12-21", "2026-12-27")
        self.assertEqual(record["title"],
                         "臺中市每週犯罪初步統計（115年12月21日至115年12月27日）："
                         "全般刑案發生1266件（當期547、補報719）、破獲962件；"
                         "竊盜發生500件（當期300、補報200）、破獲400件")
        self.assertEqual(record["event_date"], "2026-12-27")
        self.assertEqual(record["external_id"],
                         "npa-crime:13166-2026-12-21-臺中市")
        self.assertEqual(record["kind"], "crime_statistic")

    def test_label_normalization_and_skips(self):
        rows = sheet("全般刑案")
        rows.append(data_row("總計", [[1, 1, 0, 1, 0, 0, 0, "0"]]))
        rows.append(data_row("臺 中 市", [[1, 1, 0, 1, 0, 0, 0, "0"]]))
        rows.append(data_row("台中市", [[9, 9, 9, 9, 0, 0, 0, "0"]]))
        rows.append(data_row("署所屬機關", [[7, 7, 7, 7, 0, 0, 0, "0"]]))
        counts = weekly_counts(sheet_rows(ods([("20192週", rows)])))
        self.assertEqual(set(counts), {"全國", "臺中市"})
        self.assertEqual(counts["臺中市"]["全般刑案"]["total"], 1)

    def test_duplicate_name_first_row_wins_even_when_invalid(self):
        rows = sheet("全般刑案")
        rows.append(data_row("總計", [[1, 1, 0, 1, 0, 0, 0, "0"]]))
        rows.append(data_row("臺中市", [[1, "", 0, 1, 0, 0, 0, "0"]]))
        rows.append(data_row("台中市", [[9, 9, 9, 9, 0, 0, 0, "0"]]))
        counts = weekly_counts(sheet_rows(ods([("20192週", rows)])))
        self.assertNotIn("臺中市", counts)
        self.assertEqual(counts["全國"]["全般刑案"]["total"], 1)

    def test_swapped_category_blocks_same_result(self):
        def make(first, second):
            rows = sheet(first, second)
            rows.append(data_row("總計", [[1, 1, 0, 1, 0, 0, 0, "0"]] * 2))
            rows.append(data_row("臺中市", [TAICHUNG_VALUES,
                                          [500, 300, 200, 400, 0, 0, 0, "0"]]
                                 if first == "全般刑案" else
                                 [[500, 300, 200, 400, 0, 0, 0, "0"],
                                  TAICHUNG_VALUES]))
            return weekly_counts(sheet_rows(ods([("20192週", rows)])))
        self.assertEqual(make("全般刑案", "竊盜合計"),
                         make("竊盜合計", "全般刑案"))

    def test_dash_is_zero_and_blank_drops_one_category(self):
        rows = sheet("全般刑案", "機車竊盜")
        rows.append(data_row("總計", [[1, 1, 0, 1, 0, 0, 0, "0"]] * 2))
        rows.append(data_row("臺中市", [["1,266", "-", 719, 962, 0, 0, 0, "0"],
                                      [10, 20, "", 30, 0, 0, 0, "0"]]))
        counts = weekly_counts(sheet_rows(ods([("20192週", rows)])))
        city = counts["臺中市"]
        self.assertEqual(city["全般刑案"],
                         {"total": 1266, "current": 0, "late": 719,
                          "cleared": 962})
        self.assertNotIn("機車竊盜", city)

    def test_missing_category_row_and_columns_raise(self):
        rows = sheet("暴力合計")
        rows.append(data_row("總計", [[1, 1, 0, 1, 0, 0, 0, "0"]]))
        with self.assertRaises(ValueError):
            weekly_counts(sheet_rows(ods([("20192週", rows)])))
        short = [cell(""), cell("全般刑案", span=4),
                 cell(covered=True), cell(covered=True), cell(covered=True)]
        rows2 = [short,
                 [cell(""), cell("發生合計"), cell("當期發生"),
                  cell("補報發生"), cell("破當期")],
                 data_row("總計", [[1, 1, 0, 1]])]
        with self.assertRaises(ValueError):
            weekly_counts(sheet_rows(ods([("20192週", rows2)])))

    def test_no_20192_sheet(self):
        self.assertIsNone(sheet_rows(ods([("總表", [])])))


class FetchTests(unittest.TestCase):
    def fetch_adapter(self, body, today=date(2027, 1, 2)):
        adapter = NpaCrimeWeeklyAdapter(SOURCE, session=Mock(headers={}),
                                        today=today)
        response = Mock(content=body)
        patcher = patch.object(adapter, "response", return_value=response)
        patcher.start()
        self.addCleanup(patcher.stop)
        return adapter

    def test_newest_eight_weeks_and_filters(self):
        members = []
        expected_ends = []
        for i in range(10):
            start = date(2026, 12, 21) - timedelta(days=7 * i)
            end = start + timedelta(days=6)
            name = "{}年{}月{}日至{}年{}月{}日資料.ods".format(
                start.year - 1911, start.month, start.day,
                end.year - 1911, end.month, end.day)
            members.append((name, taichung_sheet()))
            if i < 7:
                expected_ends.append(end.isoformat())
        members.append(("115年8月1日至115年8月7日資料.ods", taichung_sheet()))
        members.append(("116年1月1日至116年1月7日資料.ods", taichung_sheet()))
        members.append(("115年12月26日至116年1月1日資料.ods", b"not-a-zip"))
        adapter = self.fetch_adapter(weeks_zip(members))
        records, cursor = adapter.fetch(SOURCE, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(adapter.warnings), 1)
        self.assertIn("115年12月26日至116年1月1日資料.ods",
                      adapter.warnings[0])
        got = sorted({record["event_date"] for record in records})
        self.assertEqual(got, sorted(expected_ends))
        self.assertEqual(adapter.base_records, len(records))
        source = crime_source()
        for record in records:
            normalize(source, record)

    def test_damaged_compressed_member_warns_and_keeps_other_weeks(self):
        damaged = "115年12月26日至116年1月1日資料.ods"
        members = [(WEEK_NAME, taichung_sheet()),
                   (damaged, taichung_sheet())]
        body = weeks_zip_damaged_member(members, damaged)
        adapter = self.fetch_adapter(body)
        records, cursor = adapter.fetch(SOURCE, None)
        self.assertIsNone(cursor)
        self.assertEqual(len(adapter.warnings), 1)
        self.assertIn(damaged, adapter.warnings[0])
        self.assertEqual({record["event_date"] for record in records},
                         {"2026-12-27"})

    def test_cursor_raises(self):
        adapter = self.fetch_adapter(weeks_zip([]))
        with self.assertRaises(ValueError):
            adapter.fetch(SOURCE, {"x": 1})

    def test_today_must_be_date_or_none(self):
        with self.assertRaises(ValueError):
            NpaCrimeWeeklyAdapter(SOURCE, session=Mock(headers={}),
                                  today="2027-01-02")


class SourceTests(unittest.TestCase):
    def test_fresh_dict_each_call(self):
        first, second = crime_source(), crime_source()
        self.assertIsNot(first, second)
        self.assertEqual(first, second)
        first["scope"]["refresh_days"] = 99
        self.assertEqual(crime_source()["scope"]["refresh_days"], 1)
        self.assertEqual(second["scope"]["refresh_days"], 1)

    def test_source_fields(self):
        source = crime_source()
        self.assertEqual(source["national_source_id"], "N-NPA-CRIME-WEEKLY")
        self.assertEqual(source["status"], "IMPLEMENTED_ODS")
        self.assertEqual(source["transport"], "HTTPS_ZIP")
        self.assertEqual(source["license_source_url"],
                         "https://data.gov.tw/dataset/13166")
        self.assertEqual(source["verified_at"], "2027-01-02")
        self.assertEqual(source["scope"],
                         {"jurisdiction": "全國", "refresh_days": 1,
                          "retention_days": 70})


class NationalSyncRegistrationTests(unittest.TestCase):
    def cli(self):
        spec = importlib.util.spec_from_file_location(
            "national_sync", ROOT / "scripts/national-sync.py")
        cli = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cli)
        return cli

    def test_source_registered(self):
        cli = self.cli()
        self.assertEqual(cli.ADAPTERS["npa_crime_weekly"], NpaCrimeWeeklyAdapter)
        self.assertEqual(cli.SOURCE_ADAPTERS[CRIME_SOURCE_ID],
                         "npa_crime_weekly")


class SiteLabelTests(unittest.TestCase):
    def test_label_in_site_and_judge(self):
        for path in (ROOT / "apps/web/lib/national-search.js",
                     ROOT / "eval/ask-vs-gpt/judge.mjs"):
            text = path.read_text(encoding="utf-8")
            self.assertIn('crime_statistic: "每週犯罪初步統計"', text, str(path))


if __name__ == "__main__":
    unittest.main()
