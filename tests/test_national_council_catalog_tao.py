"""Tests for the offline TAO council catalog CLI."""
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
    "council_catalog_cli_tao", ROOT / "scripts/national-council-catalog.py")
cli = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(cli)

TAO_PAGE = (
    '<a href="/upload/41/2026092314112461917第20次會議：警察局工作報告及說明.pdf">下載</a>'
    '<a href="/upload/41/2026010100000000000其他局處.pdf">x</a>'
)


def tao_source():
    registry = json.loads(
        (ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8")
    )
    return next(
        s for s in registry["sources"] if s["national_source_id"] == "N-COUNCIL-TAO"
    )


class BuildRecordsTests(unittest.TestCase):
    def test_tao_page(self):
        records = cli.build_records(TAO_PAGE, "tao")
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["kind"], "council_transcript")
        self.assertEqual(records[0]["event_date"], "2026-09-23")
        self.assertEqual(records[0]["case_number"], "警察局工作報告及說明")
        self.assertEqual(records[0]["title"], "第20次會議：警察局工作報告及說明")
        self.assertTrue(
            records[0]["official_url"].startswith(
                "https://www.tycc.gov.tw/upload/41/"))
        self.assertTrue(records[0]["external_id"].startswith("tao-report:"))

    def test_year_rejected_for_tao(self):
        with self.assertRaises(ValueError):
            cli.build_records(TAO_PAGE, "tao", 2026)


class MainTests(unittest.TestCase):
    def test_out_file_loads_as_fixture(self):
        with tempfile.TemporaryDirectory() as tmp:
            page = Path(tmp) / "page.html"
            page.write_text(TAO_PAGE, encoding="utf-8")
            out = Path(tmp) / "sub" / "out.json"
            output = io.StringIO()
            with contextlib.redirect_stdout(output):
                code = cli.main(["tao", str(page), "--out", str(out)])
            self.assertEqual(code, 0)
            result = json.loads(output.getvalue())
            self.assertEqual(result["status"], "OK")
            self.assertEqual(result["records"], 1)

            fetched, cursor = FixtureAdapter(out).fetch(None, None)
            self.assertIsNone(cursor)
            self.assertEqual(len(fetched), 1)
            normalized = normalize(tao_source(), fetched[0])
            self.assertEqual(normalized["source_id"], "N-COUNCIL-TAO")

    def test_missing_file_returns_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            missing = Path(tmp) / "missing.html"
            errors = io.StringIO()
            with contextlib.redirect_stderr(errors):
                code = cli.main(["tao", str(missing)])
            self.assertEqual(code, 1)
            self.assertEqual(json.loads(errors.getvalue())["status"], "ERROR")


if __name__ == "__main__":
    unittest.main()
