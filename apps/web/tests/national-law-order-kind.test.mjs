import assert from "node:assert/strict";
import test from "node:test";
import { KIND_LABELS, filtersFromQuery, emptyResultHint, filtersShareSearch } from "../lib/national-search.js";

test("police_law_order is a frozen label placed between fraud_statistic and tender", () => {
  assert.equal(KIND_LABELS.police_law_order, "警政署法規命令");
  assert.equal(Object.isFrozen(KIND_LABELS), true);
  const keys = Object.keys(KIND_LABELS);
  assert.equal(keys.indexOf("police_law_order"), keys.indexOf("fraud_statistic") + 1);
  assert.equal(keys.indexOf("police_law_draft"), keys.indexOf("police_law_order") + 1);
});

test("police_law_order survives filter parsing and rejects look-alike kinds", () => {
  assert.equal(filtersFromQuery("?kind=police_law_order").kind, "police_law_order");
  const withQuery = filtersFromQuery("?q=陞遷&kind=police_law_order");
  assert.equal(withQuery.q, "陞遷");
  assert.equal(withQuery.kind, "police_law_order");
  assert.equal(filtersFromQuery("?kind=police_law_order_x").kind, "");
});

test("police_law_order round-trips through share URLs and is named in empty hints", () => {
  assert.equal(filtersShareSearch({ kind: "police_law_order" }), "?kind=police_law_order");
  assert.ok(emptyResultHint({ kind: "police_law_order" }).includes("目前只查類型「警政署法規命令」"));
});
