import assert from "node:assert/strict";
import test from "node:test";
import { KIND_LABELS, filtersFromQuery, emptyResultHint } from "../lib/national-search.js";

test("fraud_statistic is labeled 打詐執行成效 right after police_press_release and stays frozen", () => {
  assert.equal(KIND_LABELS.fraud_statistic, "打詐執行成效");
  assert.equal(Object.isFrozen(KIND_LABELS), true);
  const keys = Object.keys(KIND_LABELS);
  assert.equal(keys.indexOf("fraud_statistic"), keys.indexOf("police_press_release") + 1);
});

test("filtersFromQuery keeps fraud_statistic kind and drops unknown kinds", () => {
  assert.equal(filtersFromQuery("?kind=fraud_statistic").kind, "fraud_statistic");
  const filters = filtersFromQuery("?q=詐騙&kind=fraud_statistic");
  assert.equal(filters.q, "詐騙");
  assert.equal(filters.kind, "fraud_statistic");
  assert.equal(filtersFromQuery("?kind=fraud_statistic_x").kind, "");
});

test("emptyResultHint prints the Chinese label for fraud_statistic", () => {
  assert.ok(emptyResultHint({ kind: "fraud_statistic" }).includes("目前只查類型「打詐執行成效」"));
});
