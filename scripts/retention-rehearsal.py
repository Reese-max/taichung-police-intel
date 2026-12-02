"""Run the #39 retention exercise with fixed synthetic data and no external services."""

from contextlib import closing
from hashlib import sha256
import json
import sqlite3

import migration_replay


CAPTURED_AT = "2026-11-24T00:00:00+00:00"
BEFORE = "2026-11-30T23:59:59+00:00"
AT_EXPIRY = "2026-12-01T00:00:00+00:00"
AFTER = "2026-12-01T00:00:01+00:00"
ALERT = "fixture-alert"
MINUTES = "fixture-minutes"
CONTROL = "fixture-control"
APPROVED_WITHDRAWALS = (MINUTES,)
LAYERS = ("raw_snapshot", "normalized_document", "publication", "query_index",
          "restore_staging", "local_cache")
EXPIRY = "RETENTION_EXPIRED"
WITHDRAWAL = "CONFIRMED_SOURCE_WITHDRAWAL"


class InterruptedRehearsal(RuntimeError):
    pass


def fixture(record_id, source_id, *, origin="https://example.invalid"):
    body = f"FIXTURE_PRIVATE_PAYLOAD {record_id}"
    return {
        "record_id": record_id,
        "source_id": source_id,
        "captured_at": CAPTURED_AT,
        "content_sha256": sha256(body.encode("utf-8")).hexdigest(),
        "title": f"Synthetic {record_id}",
        "official_url": f"{origin}/__retention_rehearsal__/{record_id}",
        "body": body,
        "audit_refs": [f"audit-{record_id}"],
    }


def publish(rows, retention, policy):
    published = []
    for row in rows:
        key = row["record_id"]
        retention.check_feed_archive(row, row["source_id"], key, policy=policy)
        projection = retention.project_public_record(row, policy=policy, layer="publication")
        published.append({**projection["projected_fields"], "record_id": key,
                          "source_id": row["source_id"], "captured_at": row["captured_at"]})
    return published


def canonical_artifacts(feed_rows, observed_at, query):
    policy = query.load_current_policy()
    binding = query.load_policy_module().policy_binding(policy)
    shared = {"schema_version": 1, "generated_at": observed_at, "source_policy": binding}
    run = "retention-rehearsal-" + observed_at
    # The real Query Store only admits approved active sources. The transient
    # candidate is exercised separately by the retention-index projection.
    items = [{"stable_id": row["record_id"], "source_id": row["source_id"],
              "title": row["title"], "content_sha256": row["content_sha256"],
              "official_url": row["official_url"],
              "freshness_status": "FRESH"}
             for row in feed_rows if row["source_id"] in policy["active_source_ids"]]
    feed = {**shared, "collection_run_id": run, "items": items}
    status = {**shared, "latest_collection_run": {"collection_run_id": run, "status": "SUCCESS"},
              "sources": [{"source_id": sid, "source_name": f"Synthetic {sid}"}
                          for sid in policy["active_source_ids"]]}
    brief = {**shared, "source_collection_run_id": run, "source_status_generated_at": observed_at}
    hashes = {name: query.sha256_bytes(query.canonical_json(value))
              for name, value in zip(("feed", "status", "brief"), (feed, status, brief))}
    return feed, query.build_store(feed, status, brief, hashes, policy=policy)


def seed(db, records, retention, policy):
    db.executescript("""
        CREATE TABLE copies (
            record_id TEXT, layer TEXT, payload TEXT, PRIMARY KEY (record_id, layer)
        );
        CREATE TABLE dispositions (record_id TEXT PRIMARY KEY, receipt TEXT NOT NULL);
    """)
    snapshots = {}
    with db:
        for record in records:
            key = record["record_id"]
            public = publish([record], retention, policy)[0]
            index = retention.project_query_index([public], observed_at=BEFORE, policy=policy)
            layers = (record["body"], record, public, index["entries"][0], record, public)
            snapshots[key] = dict(zip(LAYERS, layers))
            db.executemany("INSERT INTO copies VALUES (?, ?, ?)",
                           [(key, name, json.dumps(value)) for name, value in snapshots[key].items()])
    return snapshots


def copy_hashes(db):
    copies = {}
    for key, layer, payload in db.execute("SELECT record_id, layer, payload FROM copies ORDER BY record_id"):
        digest = None if payload is None else sha256(payload.encode("utf-8")).hexdigest()
        copies.setdefault(key, {})[layer] = digest
    return {key: {layer: layers[layer] for layer in LAYERS} for key, layers in copies.items()}


def active_read_ids(db):
    return [key for (key,) in db.execute("""
        SELECT DISTINCT copies.record_id FROM copies
        LEFT JOIN dispositions USING (record_id)
        WHERE payload IS NOT NULL AND dispositions.record_id IS NULL
        ORDER BY copies.record_id
    """)]


def plan_private_copies(record, observed_at, retention, policy):
    manifest = [{"record_id": record["record_id"], "source_id": record["source_id"],
                 "layer": layer, "captured_at": record["captured_at"],
                 "audit_refs": record["audit_refs"], "content_sha256": record["content_sha256"],
                 "source_available": record.get("source_available", True)}
                for layer in ("raw_snapshot", "normalized_document")]
    return retention.plan_expiry(manifest, observed_at=observed_at, policy=policy)


def record_dispositions(db, records, plan, source_observations, manifest_sha, retention, policy):
    """Record the decision before modifying copies; old restore inputs cannot alter this ledger."""
    by_id = {record["record_id"]: record for record in records}
    planned_actions = {row["layer"]: row["action"] for row in plan["records"]}
    decisions = [(ALERT, EXPIRY)] if planned_actions == {
        "raw_snapshot": "PURGE_RAW_KEEP_AUDIT", "normalized_document": "PURGE_RAW_KEEP_AUDIT"
    } else []
    decisions.extend((key, WITHDRAWAL) for key, observation in source_observations.items()
                     if key in APPROVED_WITHDRAWALS and observation == WITHDRAWAL)
    with db:
        writes = 0
        for key, reason in sorted(decisions):
            record = by_id[key]
            if not record["audit_refs"]:
                raise ValueError("a disposition requires audit linkage")
            withdrawn = reason == WITHDRAWAL
            observed = {**record, "source_available": not withdrawn}
            canonical = retention.project_public_record(observed, policy=policy, layer="canonical_event")
            decision_plan = (plan_private_copies(observed, plan["observed_at"], retention, policy)
                             if withdrawn else plan)
            receipt = {
                "record_id": key, "source_id": record["source_id"], "reason": reason,
                "version": record["captured_at"], "content_sha256": record["content_sha256"],
                "audit_refs": record["audit_refs"], "source_availability": canonical["source_availability"],
                "canonical_projection_sha256": canonical["projection_hash"],
                "observed_at": plan["observed_at"], "policy_hash": policy["policy_hash"],
                "manifest_sha256": manifest_sha, "dry_run_sha256": decision_plan["receipt_sha256"],
                "replay_limitation": (retention.REPLAY_LIMITATION_SOURCE_UNAVAILABLE
                                      if withdrawn else "RAW_SNAPSHOT_EXPIRED"),
            }
            writes += db.execute("INSERT OR IGNORE INTO dispositions VALUES (?, ?)",
                                 (key, json.dumps(receipt))).rowcount
    return writes


def invalidate_copies(db, *, interrupt=False):
    targets = db.execute("""
        SELECT record_id, layer FROM copies JOIN dispositions USING (record_id)
        WHERE payload IS NOT NULL ORDER BY record_id, layer
    """).fetchall()
    for key, layer in targets:
        with db:
            db.execute("UPDATE copies SET payload = NULL WHERE record_id = ? AND layer = ?", (key, layer))
        if interrupt:
            raise InterruptedRehearsal("injected interruption after the first committed copy update")
    return len(targets)


def admit_restore(db, rows, retention, policy):
    accepted, rejected = [], []
    for row in rows:
        key = row["record_id"]
        if db.execute("SELECT 1 FROM dispositions WHERE record_id = ?", (key,)).fetchone():
            rejected.append(key)
            continue
        # Inspect the original payload before any public projection can strip its flags.
        try:
            accepted.extend(publish([row], retention, policy))
        except ValueError:
            rejected.append(key)
    return accepted, sorted(rejected)


def restore_rehearsal(db, snapshots, retention, policy, query):
    old_public = [layers["publication"] for layers in snapshots.values()]
    old_feed, old_store = canonical_artifacts(old_public, BEFORE, query)
    previous = migration_replay.replay_publication({"feed": old_feed})["state"]
    inputs = {
        "old_snapshot": [layers["normalized_document"] for layers in snapshots.values()],
        "old_lkg": [{**row, "change_type": "LKG"} for row in old_public],
        "backup_restore": [layers["restore_staging"] for layers in snapshots.values()],
        "sensitive": [{**fixture("fixture-sensitive", "S-004"),
                       "payload": {"contains_personal_data": True, "body": "FIXTURE_SENSITIVE_PAYLOAD"}}],
    }
    rejected, accepted = {}, {}
    for name, rows in inputs.items():
        projected, rejected[name] = admit_restore(db, rows, retention, policy)
        for row in projected:
            accepted.setdefault(row["record_id"], row)

    rows = list(accepted.values())
    feed, store = canonical_artifacts(rows, AFTER, query)
    index = retention.project_query_index(rows, observed_at=AFTER, policy=policy)
    # Reapply the same disposition ledger to prior replay state before comparing
    # snapshots. Normal missing-row grace periods must not revive a withdrawal.
    previous["items"] = {
        identity: item for identity, item in previous["items"].items()
        if not db.execute("SELECT 1 FROM dispositions WHERE record_id = ?",
                          (item["stable_key"],)).fetchone()
    }
    replay = migration_replay.replay_publication({"feed": feed, "previous_state": previous})
    rebuilt_outputs = json.dumps([feed, store, index, replay])
    return {
        "forbidden_payload_observations": sum(marker in rebuilt_outputs for marker in
                                              ("FIXTURE_PRIVATE_PAYLOAD", "FIXTURE_SENSITIVE_PAYLOAD")),
        "before_query_ids": [row["canonical_id"] for row in old_store["items"]],
        "query_ids": [row["canonical_id"] for row in store["items"]],
        "query_generation": store["generation_id"],
        "retention_index_ids": [row["record_id"] for row in index["entries"]],
        "replay_input_ids": [row["stable_id"] for row in feed["items"]],
        "replay_state_ids": sorted(row["stable_key"] for row in replay["state"]["items"].values()),
        "replay_state_sha256": replay["replay_receipt"]["state_sha256"],
        "rejected": rejected,
        "active_read_ids": active_read_ids(db),
    }


def rehearse(db):
    query = migration_replay.load_query_store_module()
    retention = query.load_retention_module()
    policy = retention.compile_policy()
    source = next(row for row in query.load_current_policy()["active_sources"] if row["source_id"] == "S-004")
    origin = source["approved_origins"][0]
    alert = fixture(ALERT, "S-031")
    minutes = fixture(MINUTES, "S-004", origin=origin)
    control = fixture(CONTROL, "S-004", origin=origin)
    records = [alert, minutes, control]
    snapshots = seed(db, records, retention, policy)
    before = copy_hashes(db)
    manifest_sha = migration_replay.sha256({
        "policy_hash": policy["policy_hash"], "copies": before, "approved_withdrawals": APPROVED_WITHDRAWALS,
        "versions": {record["record_id"]: record["captured_at"] for record in records},
    })
    moments = {"before": BEFORE, "at": AT_EXPIRY, "after": AFTER}
    plans = {name: plan_private_copies(alert, instant, retention, policy) for name, instant in moments.items()}
    plans["missing_audit"] = plan_private_copies({**alert, "audit_refs": []}, AT_EXPIRY, retention, policy)
    plans["minutes_without_withdrawal"] = plan_private_copies(minutes, AFTER, retention, policy)
    plans["withdrawal"] = plan_private_copies({**minutes, "source_available": False}, AT_EXPIRY, retention, policy)
    gates = {}
    for label, plan, observations in [
        ("before_expiry", plans["before"], {}),
        ("missing_audit", plans["missing_audit"], {}),
        ("http_404", plans["before"], {MINUTES: "HTTP_404"}),
        ("unapproved_withdrawal", plans["before"], {CONTROL: WITHDRAWAL}),
    ]:
        record_dispositions(db, records, plan, observations, manifest_sha, retention, policy)
        gates[label] = [key for (key,) in db.execute("SELECT record_id FROM dispositions ORDER BY record_id")]

    record_dispositions(db, records, plans["at"], {MINUTES: WITHDRAWAL}, manifest_sha, retention, policy)
    try:
        invalidate_copies(db, interrupt=True)
    except InterruptedRehearsal as error:
        interruption = {
            "error": str(error),
            "remaining_copies": db.execute("SELECT COUNT(*) FROM copies JOIN dispositions USING (record_id) "
                                           "WHERE payload IS NOT NULL").fetchone()[0],
            "active_read_ids": active_read_ids(db),
        }
    else:
        raise AssertionError("the interruption did not occur")
    resume_copy_writes = invalidate_copies(db)
    after = copy_hashes(db)
    retry = {
        "audit_writes": record_dispositions(db, records, plans["after"], {MINUTES: WITHDRAWAL}, manifest_sha, retention, policy),
        "copy_writes": invalidate_copies(db),
    }
    return {
        "schema_version": 1, "mode": "ISOLATED_SYNTHETIC",
        "policy_version": policy["policy_version"], "policy_hash": policy["policy_hash"],
        "manifest_sha256": manifest_sha,
        "copies": {"before": before, "after": after},
        "plans": {name: {"dry_run": plan["dry_run"], "observed_at": plan["observed_at"],
                         "actions": [row["action"] for row in plan["records"]],
                         "receipt_sha256": plan["receipt_sha256"]} for name, plan in plans.items()},
        "gates": gates, "interruption": interruption, "resume_copy_writes": resume_copy_writes, "retry": retry,
        "history": [json.loads(row[0]) for row in db.execute("SELECT receipt FROM dispositions ORDER BY record_id")],
        "restore": restore_rehearsal(db, snapshots, retention, policy, query),
    }


if __name__ == "__main__":
    with closing(sqlite3.connect(":memory:")) as connection:
        print(json.dumps(rehearse(connection), ensure_ascii=False, indent=2))
