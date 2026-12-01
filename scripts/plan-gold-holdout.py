#!/usr/bin/env python3
"""Produce a deterministic, unscored sample plan from an offline inventory."""

import argparse
from collections import defaultdict
from datetime import date
import hashlib
import json
from pathlib import Path


def iso_day(value):
    if isinstance(value, str):
        day = date.fromisoformat(value)
        if day.isoformat() == value:
            return day
    raise ValueError("expected YYYY-MM-DD")


def plan_samples(inventory, split_date, seed, dev_events, holdout_events):
    if (not isinstance(inventory, dict)
            or type(inventory.get("schema_version")) is not int
            or inventory["schema_version"] != 1):
        raise ValueError("inventory schema_version must be 1")
    versions = inventory.get("versions")
    if set(inventory) != {"schema_version", "versions"} or not isinstance(versions, list):
        raise ValueError("inventory requires a versions array")
    if min(dev_events, holdout_events) < 1:
        raise ValueError("each split requires a positive event target")

    groups = defaultdict(list)
    document_events = {}
    version_keys = set()
    fields = {"event_id", "document_id", "version_id", "available_on"}
    for number, row in enumerate(versions, 1):
        if (not isinstance(row, dict) or set(row) != fields
                or any(not isinstance(value, str) or not value or value.strip() != value for value in row.values())):
            raise ValueError(f"version row {number}: invalid inventory fields")
        event, document, version = row["event_id"], row["document_id"], row["version_id"]
        key = (document, version)
        if document_events.setdefault(document, event) != event:
            raise ValueError(f"document maps to multiple events: {document}")
        if key in version_keys:
            raise ValueError(f"duplicate document version: {document}/{version}")
        version_keys.add(key)
        try:
            day = iso_day(row["available_on"])
        except ValueError as exc:
            raise ValueError(f"version row {number}: invalid available_on date") from exc
        groups[event].append((day, row))

    eligible = {"dev": [], "holdout": []}
    crossing = []
    for event, rows in groups.items():
        days = [day for day, _ in rows]
        if max(days) <= split_date:
            eligible["dev"].append(event)
        elif min(days) > split_date:
            eligible["holdout"].append(event)
        else:
            crossing.append(event)

    def seed_rank(event):
        return hashlib.sha256(json.dumps([seed, event]).encode("ascii")).digest(), event

    splits = {}
    for split, target in (("dev", dev_events), ("holdout", holdout_events)):
        available = eligible[split]
        selected = sorted(available, key=seed_rank)[:target]
        rows = sorted(
            (row for event in selected for _, row in groups[event]),
            key=lambda row: (row["document_id"], row["version_id"]),
        )
        splits[split] = {
            "requested_event_count": target,
            "eligible_event_count": len(available),
            "selected_event_count": len(selected),
            "event_shortfall": target - len(selected),
            "event_ids": selected,
            "document_count": len({row["document_id"] for row in rows}),
            "version_count": len(rows),
            "versions": rows,
        }
    canonical_inventory = sorted(versions, key=lambda row: (row["document_id"], row["version_id"]))
    return {
        "schema_version": 1,
        "dataset_type": "UNSCORED_HOLDOUT_PLAN",
        "inventory_sha256": hashlib.sha256(json.dumps(canonical_inventory, sort_keys=True).encode("ascii")).hexdigest(),
        "split_date": split_date.isoformat(),
        "seed": seed,
        "cross_cutoff_event_ids": sorted(crossing),
        "splits": splits,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inventory", type=Path)
    parser.add_argument("--split-date", required=True, help="inclusive final development date, YYYY-MM-DD")
    parser.add_argument("--seed", required=True, type=int)
    parser.add_argument("--dev-events", required=True, type=int)
    parser.add_argument("--holdout-events", required=True, type=int)
    args = parser.parse_args()
    try:
        inventory = json.loads(args.inventory.read_text(encoding="utf-8"))
        plan = plan_samples(inventory, iso_day(args.split_date), args.seed, args.dev_events, args.holdout_events)
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    print(json.dumps(plan, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
