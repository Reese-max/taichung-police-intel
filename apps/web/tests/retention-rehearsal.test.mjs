import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { before, test } from "node:test";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const python = process.platform === "win32" ? "python" : "python3";
const layers = ["raw_snapshot", "normalized_document", "publication", "query_index",
  "restore_staging", "local_cache"];
const alert = "fixture-alert";
const minutes = "fixture-minutes";
const control = "fixture-control";
let receipt;

function rehearse() {
  const result = spawnSync(python, ["-X", "utf8", "-B", "scripts/retention-rehearsal.py"], {
    cwd: repo, encoding: "utf8", timeout: 60000,
  });
  assert.equal(result.status, 0, result.error?.message ?? result.stderr);
  return JSON.parse(result.stdout);
}

before(() => { receipt = rehearse(); });

test("seven-day boundary keeps the dry-run and missing-audit cases read-only", () => {
  assert.equal(receipt.mode, "ISOLATED_SYNTHETIC");
  assert.match(receipt.manifest_sha256, /^[a-f0-9]{64}$/);
  assert.match(receipt.policy_hash, /^[a-f0-9]{64}$/);
  const { before, at, after, missing_audit } = receipt.plans;
  assert.deepEqual(before.actions, ["RETAIN", "RETAIN"]);
  assert.deepEqual(at.actions, ["PURGE_RAW_KEEP_AUDIT", "PURGE_RAW_KEEP_AUDIT"]);
  assert.deepEqual(after.actions, at.actions);
  assert.deepEqual(missing_audit.actions, ["BLOCKED_NO_AUDIT_LINKAGE", "BLOCKED_NO_AUDIT_LINKAGE"]);
  assert.deepEqual(receipt.plans.minutes_without_withdrawal.actions, before.actions);
  for (const plan of Object.values(receipt.plans)) {
    assert.equal(plan.dry_run, true);
    assert.match(plan.receipt_sha256, /^[a-f0-9]{64}$/);
  }
  assert.deepEqual(receipt.gates, { before_expiry: [], missing_audit: [], http_404: [], unapproved_withdrawal: [] });
});

test("interruption gates reads, resume clears every copy and retry writes nothing", () => {
  assert.match(receipt.interruption.error, /injected/);
  assert.equal(receipt.interruption.remaining_copies, 2 * layers.length - 1);
  assert.equal(receipt.resume_copy_writes, receipt.interruption.remaining_copies);
  assert.deepEqual(receipt.interruption.active_read_ids, [control]);
  for (const id of [alert, minutes]) {
    assert.deepEqual(Object.keys(receipt.copies.before[id]), layers);
    for (const layer of layers) {
      assert.match(receipt.copies.before[id][layer], /^[a-f0-9]{64}$/);
      assert.equal(receipt.copies.after[id][layer], null, `${id}/${layer}`);
    }
  }
  assert.deepEqual(receipt.copies.before[control], receipt.copies.after[control]);
  assert.deepEqual(receipt.retry, { copy_writes: 0, audit_writes: 0 });
  assert.equal(receipt.history.length, 2);
  for (const record of receipt.history) {
    assert.match(record.content_sha256, /^[a-f0-9]{64}$/);
    assert.match(record.audit_refs[0], /^audit-fixture-/);
    assert.equal(record.version, "2026-11-24T00:00:00+00:00");
  }
  const historical = receipt.history.find(row => row.record_id === minutes);
  assert.equal(historical.reason, "CONFIRMED_SOURCE_WITHDRAWAL");
  assert.equal(historical.source_availability, "SOURCE_NO_LONGER_AVAILABLE");
  assert.equal(historical.replay_limitation, "SOURCE_NO_LONGER_AVAILABLE_REPLAY_PARTIAL");
  assert.equal(historical.dry_run_sha256, receipt.plans.withdrawal.receipt_sha256);
  const expired = receipt.history.find(row => row.record_id === alert);
  assert.equal(expired.reason, "RETENTION_EXPIRED");
  assert.equal(expired.replay_limitation, "RAW_SNAPSHOT_EXPIRED");
  assert.equal(expired.dry_run_sha256, receipt.plans.at.receipt_sha256);
});

test("snapshot, LKG and backup restore cannot revive expired or withdrawn records", () => {
  const { restore } = receipt;
  assert.deepEqual(restore.before_query_ids, [control, minutes]);
  assert.deepEqual(restore.query_ids, [control]);
  assert.deepEqual(restore.retention_index_ids, [control]);
  assert.deepEqual(restore.replay_input_ids, [control]);
  assert.deepEqual(restore.replay_state_ids, [control]);
  assert.match(restore.query_generation, /^[a-f0-9]{64}$/);
  assert.match(restore.replay_state_sha256, /^[a-f0-9]{64}$/);
  for (const input of ["old_snapshot", "old_lkg", "backup_restore"]) {
    assert.deepEqual(restore.rejected[input], [alert, minutes]);
  }
  assert.deepEqual(restore.rejected.sensitive, ["fixture-sensitive"]);
  assert.deepEqual(restore.active_read_ids, [control]);
  assert.equal(restore.forbidden_payload_observations, 0);
  assert.doesNotMatch(JSON.stringify(receipt), /FIXTURE_PRIVATE_PAYLOAD|FIXTURE_SENSITIVE_PAYLOAD/);
});

test("rehearsal receipts are deterministic", () => {
  assert.deepEqual(rehearse(), receipt);
});
