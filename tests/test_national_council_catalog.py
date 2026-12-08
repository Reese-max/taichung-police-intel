"""Tests for the offline KHH/NTP council catalog CLI."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest

from national.adapters.fixture import FixtureAdapter
from national.loader import normalize

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "council_catalog_cli", ROOT / "scripts/national-council-catalog.py")
cli = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(cli)

KHH_PAGE = (
    '<table><tr><td>115/09/23</td><td>警消衛環部門業務質詢</td>'
    '<td><a href="/Common/FileDownload.ashx?path=/Upload/Attachment/'
    'BulletinDraft/7941/&amp;filename=a.pdf">下載</a></td></tr></table>'
)
NTP_PAGE = (
    '<a href="/Mam/BookAnnex/202108/aaaa.pdf">'
    '8月3日王議員明哲個人書面質詢及答復</a>'
)


def nwt_source():
    registry = json.loads(
        (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8")
    )
    return next(
        s for s in registry["sources"] if s["national_source_id"] == "N-COUNCIL-NWT"
    )


class BuildRecordsTests(unittest.TestCase):
    def test_khh_page(self):
        records = cli.build_records(KHH_PAGE, "khh")
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["kind"], "council_transcript")
        self.assertEqual(records[0]["event_date"], "2026-09-23")
        self.assertEqual(
            records[0]["official_url"],
            "https://cissearch.kcc.gov.tw/Common/FileDownload.ashx"
            "?path=/Upload/Attachment/BulletinDraft/7941/&filename=a.pdf")

    def test_ntp_page(self):
        records = cli.build_records(NTP_PAGE, "ntp", 2021)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["kind"], "council_written_interpellation")
        self.assertEqual(records[0]["event_date"], "2021-08-03")
        self.assertEqual(records[0]["case_number"], "議員個人書面質詢及答復")
        self.assertEqual(
            records[0]["official_url"],
            "https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/aaaa.pdf")

    def test_year_and_city_validation(self):
        with self.assertRaises(ValueError):
            cli.build_records(NTP_PAGE, "ntp")
        with self.assertRaises(ValueError):
            cli.build_records(KHH_PAGE, "khh", 2021)
        with self.assertRaises(ValueError):
            cli.build_records(KHH_PAGE, "tpe")


class MainTests(unittest.TestCase):
    def test_out_file_loads_as_fixture(self):
        with tempfile.TemporaryDirectory() as tmp:
            page = Path(tmp) / "page.html"
            page.write_text(NTP_PAGE, encoding="utf-8")
            out = Path(tmp) / "sub" / "out.json"
            output = io.StringIO()
            with contextlib.redirect_stdout(output):
                code = cli.main(["ntp", str(page), "--year", "2021",
                                 "--out", str(out)])
            self.assertEqual(code, 0)
            self.assertTrue(out.exists())
            records = json.loads(out.read_text(encoding="utf-8"))
            self.assertEqual(len(records), 1)
            self.assertTrue(records[0]["external_id"].startswith("ntp-annex:"))

            fetched, cursor = FixtureAdapter(out).fetch(None, None)
            self.assertIsNone(cursor)
            self.assertEqual(len(fetched), 1)
            normalized = normalize(nwt_source(), fetched[0])
            self.assertEqual(normalized["source_id"], "N-COUNCIL-NWT")

    def test_missing_file_returns_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            missing = Path(tmp) / "missing.html"
            errors = io.StringIO()
            with contextlib.redirect_stderr(errors):
                code = cli.main(["khh", str(missing)])
            self.assertEqual(code, 1)
            self.assertEqual(json.loads(errors.getvalue())["status"], "ERROR")


if __name__ == "__main__":
    unittest.main()
