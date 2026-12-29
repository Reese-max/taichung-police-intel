#!/usr/bin/env python3
"""Read-only audit: sample stored council_qa answers per city and re-check them
against the official page/PDF. Never writes to or deletes from any database and
never stores or prints official full text — only ids, labels, dates, links and
counts."""
import argparse
from datetime import date, datetime, timezone
import json
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import requests

from national import answer_audit
from national.adapters.tao_qa import TaoQaAdapter, qa_source as tao_qa_source
from national.adapters.tnn_qa import TnnQaAdapter, qa_source as tnn_qa_source
from national.adapters.tpe_dq_qa import TpeDqQaAdapter, qa_source as tpe_qa_source
from national.adapters.txg_qa import TxgQaAdapter, qa_source as txg_qa_source

REGISTRY = ROOT / "docs/govintel/national-sources.v1.json"
GATEWAY_INTERVAL_SECONDS = 1.0
GATEWAY_MAX_PAGES = 40
GATEWAY_PAGE_LIMIT = 50
GATEWAY_TIMEOUT_SECONDS = 30

CITY_ORDER = ("txg", "tpe", "tao", "tnn", "nwt", "khh")
CITIES = {
    "txg": {"jurisdiction": "臺中市", "source_id": "N-COUNCIL-TXG-QA"},
    "tpe": {"jurisdiction": "臺北市", "source_id": "N-COUNCIL-TPE-QA"},
    "tao": {"jurisdiction": "桃園市", "source_id": "N-COUNCIL-TAO-QA"},
    "tnn": {"jurisdiction": "臺南市", "source_id": "N-COUNCIL-TNN-QA"},
    "nwt": {"jurisdiction": "新北市", "source_id": "N-COUNCIL-NWT-QA"},
    "khh": {"jurisdiction": "高雄市", "source_id": "N-COUNCIL-KHH-CAT"},
}
# registry row -> qa_source builder -> transport adapter -> max documents.
SUPPORTED = {
    "txg": ("N-COUNCIL-TXG", txg_qa_source, TxgQaAdapter, None),
    "tpe": ("N-COUNCIL-TPE", tpe_qa_source, TpeDqQaAdapter, None),
    "tao": ("N-COUNCIL-TAO", tao_qa_source, TaoQaAdapter, 4),
    "tnn": ("N-COUNCIL-TNN", tnn_qa_source, TnnQaAdapter, 1),
}
LINE_KINDS = ("wrong_agency", "needs_review", "date_mismatch", "quote_not_found")


def gateway_get(gateway_url, params):
    """One plain GET to <gateway>/national/search, returned as a dict."""
    response = requests.get(
        gateway_url.rstrip("/") + "/national/search",
        params=params, timeout=GATEWAY_TIMEOUT_SECONDS)
    response.raise_for_status()
    payload = response.json()
    if not isinstance(payload, dict) or not isinstance(payload.get("records"), list):
        raise ValueError("invalid gateway search payload")
    return payload


def read_stored(gateway_url, jurisdiction):
    """All stored council_qa records for one jurisdiction, capped at 40 pages."""
    records = []
    cursor = None
    for _ in range(GATEWAY_MAX_PAGES):
        params = {"jurisdiction": jurisdiction, "kind": "council_qa",
                  "limit": str(GATEWAY_PAGE_LIMIT)}
        if cursor is not None:
            params["cursor"] = cursor
        time.sleep(GATEWAY_INTERVAL_SECONDS)
        payload = gateway_get(gateway_url, params)
        records.extend(payload["records"])
        cursor = payload.get("next_cursor")
        if cursor is None:
            break
    return records, cursor is not None


def audit_city(code, stored, registry_rows, args):
    entry = {"jurisdiction": CITIES[code]["jurisdiction"],
             "source_id": CITIES[code]["source_id"], "stored": 0,
             "stored_capped": False, "with_reply": 0, "sampled": 0,
             "checked": 0, "fetch_failed": 0, "unsupported": 0,
             "counts": {}, "findings": []}
    records, capped = stored
    entry["stored"] = len(records)
    entry["stored_capped"] = capped
    with_reply = [r for r in records
                  if isinstance(r.get("outcome"), str) and r["outcome"].strip()]
    entry["with_reply"] = len(with_reply)
    if code not in SUPPORTED:
        entry["unsupported"] = len(with_reply)
        return entry
    base_id, build_source, adapter_class, max_documents = SUPPORTED[code]
    source = build_source(registry_rows[base_id])
    adapter = adapter_class(source)
    try:
        sample = answer_audit.choose_sample(
            with_reply, args.sample, args.seed, max_documents=max_documents)
        entry["sampled"] = len(sample)
        if sample:
            for record, document, error in answer_audit.read_documents(
                    source["national_source_id"], sample, adapter):
                if document is None:
                    entry["fetch_failed"] += 1
                    continue
                entry["checked"] += 1
                for finding in answer_audit.audit_record(record, document):
                    entry["counts"][finding["kind"]] = \
                        entry["counts"].get(finding["kind"], 0) + 1
                    entry["findings"].append({
                        "kind": finding["kind"], "id": record.get("id"),
                        "external_id": record.get("external_id"),
                        "official_url": record.get("official_url"),
                        "detail": finding["detail"]})
    finally:
        adapter.close()
    return entry


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gateway-url", required=True)
    parser.add_argument("--sample", type=int, default=30)
    parser.add_argument("--seed", type=int, default=date.today().toordinal())
    parser.add_argument("--city", action="append", choices=CITY_ORDER,
                        help="repeatable; default is all six")
    parser.add_argument("--out", type=Path,
                        help="optional path for the JSON report")
    args = parser.parse_args(argv)
    registry = json.loads(REGISTRY.read_text(encoding="utf-8"))
    registry_rows = {row["national_source_id"]: row
                     for row in registry["sources"]}
    cities = args.city or list(CITY_ORDER)
    report = {"generated_at": datetime.now(timezone.utc).isoformat(),
              "gateway_url": args.gateway_url, "seed": args.seed, "cities": []}
    gateway_failures = 0
    for code in cities:
        city = CITIES[code]
        try:
            stored = read_stored(args.gateway_url, city["jurisdiction"])
        except Exception as error:
            gateway_failures += 1
            entry = {"jurisdiction": city["jurisdiction"],
                     "source_id": city["source_id"], "stored": 0,
                     "stored_capped": False, "with_reply": 0, "sampled": 0,
                     "checked": 0, "fetch_failed": 0, "unsupported": 0,
                     "counts": {}, "findings": [],
                     "error": type(error).__name__ + ": " + str(error)[:200]}
            report["cities"].append(entry)
            print(city["jurisdiction"], city["source_id"],
                  "gateway_error=" + entry["error"],
                  file=sys.stderr, flush=True)
            continue
        entry = audit_city(code, stored, registry_rows, args)
        report["cities"].append(entry)
        print(city["jurisdiction"], city["source_id"],
              "checked={checked}".format(**entry),
              *("{0}={1}".format(kind, entry["counts"].get(kind, 0))
                for kind in LINE_KINDS),
              file=sys.stderr, flush=True)
    output = json.dumps(report, ensure_ascii=False, indent=2)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(output + "\n", encoding="utf-8")
    print(output)
    return 1 if gateway_failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
