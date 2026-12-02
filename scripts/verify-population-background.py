"""Replay the fixed D1 population acceptance without contacting SEGIS."""

from __future__ import annotations

import argparse
from hashlib import sha256
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from intel_v2.population_background import FIELDS, MAX_BYTES, parse_population_csv


EVIDENCE = ROOT / "docs" / "govintel" / "competition-2026"
PUBLISHED = ROOT / "apps" / "web" / "public" / "data" / "population-112Y12M.json"
REFERENCE = EVIDENCE / "segis-112Y12M-taichung.verified.json"
OBSERVATIONS = EVIDENCE / "background-source-observations-2026-10-05.json"
DISTRICT_FIELDS = {
    "district_code": "TOWN_ID",
    "district_name": "TOWN",
    "population": "P_CNT",
    "households": "H_CNT",
    "male_population": "M_CNT",
    "female_population": "F_CNT",
}


def canonical_json(data: object) -> bytes:
    return json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def verify_original_csv(original_csv: Path, sample: dict) -> None:
    with original_csv.open("rb") as handle:
        body = handle.read(MAX_BYTES + 1)
    source = sample["source_receipt"]
    if len(body) != source["csv_bytes"] or sha256(body).hexdigest() != source["raw_csv_sha256"]:
        raise ValueError("original CSV hash or byte count differs from the historical receipt")
    rows = parse_population_csv(body, expected_period=sample["period"])
    if len(rows) != sample["validation"]["national_row_count"]:
        raise ValueError("original CSV national row count differs from the historical receipt")
    districts = [
        {key: row[field] for key, field in DISTRICT_FIELDS.items()}
        for row in sorted(rows, key=lambda row: row["TOWN_ID"])
        if row["COUNTY_ID"] == sample["county_code"]
    ]
    if districts != sample["districts"]:
        raise ValueError("original CSV district projection differs from the published sample")


def verify_population(*, published_path: Path = PUBLISHED, original_csv: Path | None = None) -> dict:
    with published_path.open("rb") as handle:
        published_bytes = handle.read(MAX_BYTES + 1)
    if len(published_bytes) > MAX_BYTES:
        raise ValueError("published population snapshot exceeds the bounded byte limit")
    sample = json.loads(published_bytes)
    reference = json.loads(REFERENCE.read_bytes())
    observations = json.loads(OBSERVATIONS.read_bytes())["D1"]
    projection = canonical_json(sample)
    if projection != canonical_json(reference):
        raise ValueError("published population snapshot differs from the checked-in historical reference")
    if (
        sample["source_id"] != "S-035"
        or sample["period"] != "112Y12M"
        or sample["period"] != observations["requested_period"]
        or sample["production_active"] is not False
        or sample["source_receipt"] != observations["fixed_csv_receipt"]
        or sample["validation"]["field_contract"] != list(FIELDS)
        or len(sample["districts"]) != observations["district_count"]
    ):
        raise ValueError("population reference does not match its fixed historical source evidence")
    totals = {
        key: sum(district[key] for district in sample["districts"])
        for key in sample["totals"]
    }
    if canonical_json(totals) != canonical_json(sample["totals"]):
        raise ValueError("district totals differ from the published totals")
    if original_csv is not None:
        verify_original_csv(original_csv, sample)
    return {
        "scope": "FIXED_HISTORICAL_BACKGROUND",
        "source_id": sample["source_id"],
        "source_url": sample["source_url"],
        "period": sample["period"],
        "snapshot_sha256": sha256(projection).hexdigest(),
        "published_bytes_sha256": sha256(published_bytes).hexdigest(),
        "recorded_csv_sha256": sample["source_receipt"]["raw_csv_sha256"],
        "recorded_national_row_count": sample["validation"]["national_row_count"],
        "original_csv_validation": "VERIFIED" if original_csv is not None else "NOT_RUN",
        "district_count": len(sample["districts"]),
        "totals": totals,
        "production_active": False,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--published", type=Path, default=PUBLISHED, help="Local copy of the published JSON")
    parser.add_argument("--original-csv", type=Path, help="Local copy of the original fixed-period SEGIS CSV")
    args = parser.parse_args()
    try:
        receipt = verify_population(published_path=args.published, original_csv=args.original_csv)
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(f"POPULATION_ACCEPTANCE_FAILED {error}", file=sys.stderr)
        return 2
    print(json.dumps(receipt, ensure_ascii=True, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
