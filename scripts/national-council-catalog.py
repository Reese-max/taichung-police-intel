#!/usr/bin/env python3
"""Turn a saved KHH BulletinDraft, NTP BookAnnex or TAO meeting page into loader fixture records (offline)."""
import argparse
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from national.kcc_bulletin import bulletin_draft_records, list_bulletin_drafts
from national.ntp_annex import (
    list_written_interpellation_pdfs,
    written_interpellation_records,
)
from national.tao_qa import list_report_pdfs, report_pdf_records


def build_records(page_html, city, year=None):
    if city == "khh":
        if year is not None:
            raise ValueError("--year is only valid for ntp")
        return bulletin_draft_records(list_bulletin_drafts(page_html))
    if city == "ntp":
        if year is None:
            raise ValueError("--year is required for ntp")
        return written_interpellation_records(
            list_written_interpellation_pdfs(page_html), year)
    if city == "tao":
        if year is not None:
            raise ValueError("--year is only valid for ntp")
        return report_pdf_records(list_report_pdfs(page_html))
    raise ValueError("city must be khh, ntp or tao")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("city", choices=["khh", "ntp", "tao"])
    parser.add_argument("html_file")
    parser.add_argument("--year", type=int)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args(argv)
    try:
        text = Path(args.html_file).read_text(encoding="utf-8")
        records = build_records(text, args.city, args.year)
        if args.out is not None:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(
                json.dumps(records, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8")
            print(json.dumps({"status": "OK", "records": len(records)}))
        else:
            print(json.dumps(records, ensure_ascii=False))
        return 0
    except (ValueError, OSError) as error:
        print(json.dumps({"status": "ERROR", "error": str(error)},
                         ensure_ascii=False), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
