"""Exercise the checked-in retention compiler and deterministic synthetic records."""
from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path

ROOT = Path.cwd()
spec = spec_from_file_location("retention_policy", ROOT / "scripts/retention-policy.py")
retention = module_from_spec(spec)
spec.loader.exec_module(retention)
policy = retention.compile_policy()
governance_spec = spec_from_file_location("source_policy", ROOT / "scripts/source-policy.py")
governance = module_from_spec(governance_spec)
governance_spec.loader.exec_module(governance)
approved = json.loads((ROOT / "docs/govintel/source-policy.approved.json").read_text(encoding="utf-8"))
active = {row["source_id"]: row["rights_retention_public_policy_refs"] for row in approved["active_sources"]}
at = "2026-09-21T00:00:00+00:00"
base = {"record_id": "synthetic-1", "source_id": "S-031", "layer": "raw_snapshot",
        "captured_at": "2026-09-01T00:00:00+00:00", "content_sha256": "a" * 64,
        "audit_refs": ["SYNTHETIC-AUDIT-1"], "official_url": "https://example.invalid/source"}
receipt = retention.plan_expiry([
    base,
    dict(base, record_id="synthetic-without-audit", audit_refs=[]),
    dict(base, record_id="synthetic-removed-replay", replay_required=True, source_available=False,
         source_snapshot_ref="synthetic-snapshot", locator="#item-1",
         created_at=base["captured_at"], updated_at=base["captured_at"]),
    dict(base, record_id="synthetic-no-numeric-ttl", source_id="S-004"),
], observed_at=at, policy=policy)
actions = [row["action"] for row in receipt["records"]]
assert actions == ["PURGE_RAW_KEEP_AUDIT", "BLOCKED_NO_AUDIT_LINKAGE", "KEEP_AUDIT_LINKAGE", "RETAIN"]
assert receipt["dry_run"] and receipt["records"][3]["expires_at"] is None
assert receipt["records"][2]["replay_limitation"] == "SOURCE_NO_LONGER_AVAILABLE_REPLAY_PARTIAL"

withdrawn = retention.project_public_record(
    dict(base, source_id="S-004", layer="canonical_event", source_available=False), policy=policy)
assert withdrawn["source_availability"] == "SOURCE_NO_LONGER_AVAILABLE"
assert withdrawn["projected_fields"]["content_sha256"] == base["content_sha256"]

media = dict(base, source_id="S-010", layer="query_index", full_text="synthetic embargoed body")
index = retention.project_query_index([media], observed_at=at, policy=policy)
entry = index["entries"][0]
assert entry["public_projection"] == "LINK_ONLY" and entry["source_raw_retention_expired"]
assert "synthetic embargoed body" not in json.dumps(index) and not index["extends_source_retention"]
try:
    retention.project_query_index([dict(media, contains_personal_data=True)], observed_at=at, policy=policy)
except ValueError as e:
    pii_rejection = str(e)
    assert "contains_personal_data" in pii_rejection
else:
    raise AssertionError("sensitive fixture was projected")

print(json.dumps({"active_source_ids": approved["active_source_ids"],
                  "active_rights": active, "formal_admission": governance.formal_admission(approved), "policy_version": policy["policy_version"],
                  "source_reviews_count": len(policy.get("source_reviews", {})),
                  "expiry_receipt": receipt, "withdrawn_projection": withdrawn,
                  "query_index": index, "pii_rejection": pii_rejection}, indent=2))
