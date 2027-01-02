"""Tests for the NPA dataset 176408 yearly missing-person ODS adapter."""
import io
import importlib.util
import zipfile
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

from national.adapters.npa_missing_persons import (
    MISSING_DATASET_URL, MISSING_MAX_ROWS, MISSING_SOURCE_ID,
    NpaMissingPersonsAdapter, missing_record, missing_source,
    sheet_rows, yearly_counts,
)
from national.loader import normalize

ROOT = Path(__file__).resolve().parents[1]

SOURCE = {"national_source_id": MISSING_SOURCE_ID,
          "allowed_hosts": ["https://opdadm.moi.gov.tw"],
          "robots": {"status": "HTML_NOT_ROBOTS"},
          "documented_open_api": False,
          "status": "ACTIVE",
          "min_request_interval_seconds": 1}


def cell(text="", span=1, repeat=1, value=None, covered=False):
    return {"text": text, "span": span, "repeat": repeat,
            "value": value, "covered": covered}


def data_row(label, values):
    row = [cell(label)]
    for v in values:
        row.append(cell(str(v), value=v) if isinstance(v, (int, float))
                   else cell(str(v)))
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


def missing_zip(members):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as archive:
        for name, data in members:
            archive.writestr(name, data)
    return buf.getvalue()


HEADER = [
    [cell(""), cell("總計"), cell(""), cell("男"), cell(""), cell("女"),
     cell(""), cell("幼童")],
    [cell(""), cell("發生數"), cell("查獲數"), cell("發生數"), cell("查獲數"),
     cell("發生數"), cell("查獲數"), cell("發生數")],
]
YEAR_114 = ["23,974", "23,544", "13,591", "13,234", "10,383", "10,310", "129"]
YEAR_113 = ["26,940", "27,137", "12,989", "13,013", "13,951", "14,124", "186"]
TAICHUNG_114 = ["2,963", "2,905", "1,650", "1,603", "1,313", "1,302", "16"]
TAICHUNG_113 = ["3,210", "3,349", "1,590", "1,654", "1,620", "1,695", "27"]


def sheet(*rows):
    return ods([("總表", []), ("尋齡", HEADER + list(rows))])


def rows_of(*rows):
    return sheet_rows(sheet(*rows), name_part="尋齡", max_rows=MISSING_MAX_ROWS)


class YearlyCountsTests(unittest.TestCase):
    def test_taichung_114_record_text(self):
        counts = yearly_counts(rows_of(
            data_row("114年", YEAR_114), data_row("臺中市", TAICHUNG_114)))
        record = missing_record(2025, "臺中市", counts[(2025, "臺中市")])
        self.assertEqual(record["title"],
                         "臺中市失蹤人口統計（114年）：發生數2963、查獲數2905；"
                         "男發生數1650、女發生數1313")
        self.assertEqual(record["external_id"],
                         "npa-missing:176408-114-臺中市")
        self.assertEqual(record["kind"], "missing_person_statistic")
        self.assertEqual(record["case_number"], "警政署年度失蹤人口統計")
        self.assertEqual(record["event_date"], "2025-12-31")
        self.assertEqual(record["jurisdiction"], "臺中市")
        self.assertEqual(record["official_url"], MISSING_DATASET_URL)

    def test_year_row_is_national_and_total_row_is_no_duplicate(self):
        counts = yearly_counts(rows_of(
            data_row("114年", YEAR_114),
            data_row("總計", [9, 9, 9, 9, 9, 9, 9]),
            data_row("臺中市", TAICHUNG_114)))
        self.assertEqual(counts[(2025, "全國")],
                         {"reported": 23974, "found": 23544,
                          "male": 13591, "female": 10383})

    def test_note_prefixed_and_chinese_numeral_year_labels(self):
        counts = yearly_counts(rows_of(
            data_row("總計含「被拐（抱）走」項目數據，不含「遷出未報或未按址遷入」數據八十四年",
                     YEAR_114),
            data_row("96年起刪除「被拐（抱）走」項目96年", YEAR_113)))
        self.assertEqual(counts[(1995, "全國")]["reported"], 23974)
        self.assertEqual(counts[(2007, "全國")]["reported"], 26940)

    def test_city_label_variants(self):
        counts = yearly_counts(rows_of(
            data_row("113年", YEAR_113), data_row("台中市", TAICHUNG_113),
            data_row("114年", YEAR_114), data_row("臺 中 市", TAICHUNG_114)))
        self.assertEqual(counts[(2024, "臺中市")]["reported"], 3210)
        self.assertEqual(counts[(2025, "臺中市")]["reported"], 2963)

    def test_month_partial_and_agency_rows_produce_nothing(self):
        counts = yearly_counts(rows_of(
            data_row("114年", YEAR_114),
            data_row("114年1月", [1, 1, 1, 1, 1, 1, 1]),
            data_row("1月", [1, 1, 1, 1, 1, 1, 1]),
            data_row("115年1-6月", [2, 2, 2, 2, 2, 2, 2]),
            data_row("署所屬機關", [3, 3, 3, 3, 3, 3, 3])))
        self.assertEqual(set(counts), {(2025, "全國")})

    def test_city_after_month_row_keeps_year(self):
        counts = yearly_counts(rows_of(
            data_row("114年", YEAR_114),
            data_row("114年1月", [1, 1, 1, 1, 1, 1, 1]),
            data_row("臺中市", TAICHUNG_114)))
        self.assertEqual(counts[(2025, "臺中市")]["reported"], 2963)

    def test_dash_is_zero_and_blank_cell_skips_only_that_row(self):
        counts = yearly_counts(rows_of(
            data_row("114年", ["23,974", "-", "13,591", "13,234",
                               "10,383", "10,310", "129"]),
            data_row("臺北市", ["", "2,180", "1,129", "1,176",
                              "978", "1,004", "20"]),
            data_row("臺中市", TAICHUNG_114)))
        self.assertEqual(counts[(2025, "全國")]["found"], 0)
        self.assertNotIn((2025, "臺北市"), counts)
        self.assertIn((2025, "臺中市"), counts)

    def test_missing_header_or_missing_sheet_raises(self):
        no_header = [data_row("114年", YEAR_114)]
        with self.assertRaises(ValueError):
            yearly_counts(sheet_rows(ods([("尋齡", no_header)]),
                                     name_part="尋齡"))
        no_year = HEADER + [data_row("臺中市", TAICHUNG_114)]
        with self.assertRaises(ValueError):
            yearly_counts(sheet_rows(ods([("尋齡", no_year)]),
                                     name_part="尋齡"))
        self.assertIsNone(sheet_rows(ods([("總表", HEADER)]),
                                   name_part="尋齡"))

    def test_sheet_over_300_rows_read_to_end(self):
        filler = [[cell("")] for _ in range(340)]
        rows = (HEADER + [data_row("114年", YEAR_114)] + filler
                + [data_row("臺中市", TAICHUNG_114)])
        parsed = sheet_rows(ods([("尋齡", rows)]), name_part="尋齡",
                            max_rows=MISSING_MAX_ROWS)
        self.assertGreater(len(parsed), 300)
        counts = yearly_counts(parsed)
        self.assertEqual(counts[(2025, "臺中市")]["reported"], 2963)


class FetchTests(unittest.TestCase):
    def fetch_adapter(self, body):
        adapter = NpaMissingPersonsAdapter(SOURCE, session=Mock(headers={}))
        response = Mock(content=body)
        patcher = patch.object(adapter, "response", return_value=response)
        patcher.start()
        self.addCleanup(patcher.stop)
        return adapter

    def test_records_and_normalize(self):
        rows = HEADER + [
            data_row("113年", YEAR_113), data_row("臺中市", TAICHUNG_113),
            data_row("114年", YEAR_114), data_row("臺中市", TAICHUNG_114),
            data_row("總計", [9, 9, 9, 9, 9, 9, 9]),
            data_row("114年1月", [1, 1, 1, 1, 1, 1, 1]),
        ]
        body = missing_zip([("manifest.csv", b"a,b"),
                            ("right4_15_失蹤人口.ods", ods([("尋齡", rows)]))])
        adapter = self.fetch_adapter(body)
        records, cursor = adapter.fetch(SOURCE, None)
        self.assertIsNone(cursor)
        self.assertEqual(adapter.base_records, len(records))
        ids = {record["external_id"] for record in records}
        self.assertEqual(ids, {"npa-missing:176408-113-全國",
                               "npa-missing:176408-113-臺中市",
                               "npa-missing:176408-114-全國",
                               "npa-missing:176408-114-臺中市"})
        source = missing_source()
        for record in records:
            normalize(source, record)

    def test_first_ods_member_with_sheet_wins(self):
        rows = HEADER + [data_row("114年", YEAR_114)]
        body = missing_zip([("a.ods", ods([("總表", HEADER)])),
                            ("b.ods", ods([("尋齡", rows)]))])
        adapter = self.fetch_adapter(body)
        records, _ = adapter.fetch(SOURCE, None)
        self.assertEqual([record["external_id"] for record in records],
                         ["npa-missing:176408-114-全國"])

    def test_no_sheet_raises(self):
        adapter = self.fetch_adapter(
            missing_zip([("a.ods", ods([("總表", HEADER)]))]))
        with self.assertRaises(ValueError):
            adapter.fetch(SOURCE, None)

    def test_cursor_raises(self):
        adapter = self.fetch_adapter(missing_zip([]))
        with self.assertRaises(ValueError):
            adapter.fetch(SOURCE, {"x": 1})


class SourceTests(unittest.TestCase):
    def test_fresh_dict_each_call(self):
        first, second = missing_source(), missing_source()
        self.assertIsNot(first, second)
        self.assertEqual(first, second)
        first["scope"]["refresh_days"] = 99
        self.assertEqual(missing_source()["scope"]["refresh_days"], 7)
        self.assertEqual(second["scope"]["refresh_days"], 7)

    def test_source_fields(self):
        source = missing_source()
        self.assertEqual(source["national_source_id"], "N-NPA-MISSING-PERSONS")
        self.assertEqual(source["status"], "IMPLEMENTED_ODS")
        self.assertEqual(source["transport"], "HTTPS_ZIP")
        self.assertEqual(source["license_source_url"],
                         "https://data.gov.tw/dataset/176408")
        self.assertEqual(source["scope"],
                         {"jurisdiction": "全國", "refresh_days": 7})


class NationalSyncRegistrationTests(unittest.TestCase):
    def cli(self):
        spec = importlib.util.spec_from_file_location(
            "national_sync", ROOT / "scripts/national-sync.py")
        cli = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cli)
        return cli

    def test_source_registered(self):
        cli = self.cli()
        self.assertEqual(cli.ADAPTERS["npa_missing_persons"],
                         NpaMissingPersonsAdapter)
        self.assertEqual(cli.SOURCE_ADAPTERS[MISSING_SOURCE_ID],
                         "npa_missing_persons")


class SiteLabelTests(unittest.TestCase):
    def test_label_in_site_and_judge(self):
        for path in (ROOT / "apps/web/lib/national-search.js",
                     ROOT / "eval/ask-vs-gpt/judge.mjs"):
            text = path.read_text(encoding="utf-8")
            self.assertIn('missing_person_statistic: "失蹤人口統計"', text,
                          str(path))


if __name__ == "__main__":
    unittest.main()
