import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const docs = new URL("../../../docs/govintel/competition-2026/", import.meta.url);
const receiptName = "d2-resource-observation-2026-12-03.json";

test("D2 published receipt binds the official CSV while keeping use pending", () => {
  const receipt = JSON.parse(readFileSync(new URL(receiptName, docs), "utf8"));
  const { archive, structural_audit: audit } = receipt;
  assert.equal(receipt.dataset_id, "5958");
  assert.equal(audit.source_id, "S-037");
  assert.equal(archive.http_status, 200);
  assert.equal(audit.resource_sha256, archive.csv.sha256);
  assert.equal(audit.resource_bytes, archive.csv.bytes);
  assert.ok(audit.data_rows > 0);
  assert.equal(audit.coordinate_reference_system, "UNKNOWN");
  assert.equal(audit.coordinate_validation, "NOT_RUN");
  assert.equal(audit.resource_period, "UNKNOWN");
  assert.equal(audit.rights_review, "PENDING");
  assert.equal(audit.production_active, false);
  assert.equal(audit.model_transmission_allowed, false);
  assert.equal("private_disposition_index" in audit, false);

  for (const filename of ["CURRENT_STATUS.md", "DATA_SOURCE_MATRIX.md", "ACCEPTANCE_CHECKLIST.md"]) {
    assert.ok(readFileSync(new URL(filename, docs), "utf8").includes(receiptName), filename);
  }
});
