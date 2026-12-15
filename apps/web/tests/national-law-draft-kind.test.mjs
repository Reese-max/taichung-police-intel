import assert from "node:assert/strict";
import test from "node:test";
import { KIND_LABELS, filtersFromQuery, emptyResultHint, filtersShareSearch } from "../lib/national-search.js";

test("police_law_draft is a frozen label placed between police_law_order and tender", () => {
  assert.equal(KIND_LABELS.police_law_draft, "警政署法規草案預告");
  assert.equal(Object.isFrozen(KIND_LABELS), true);
  const keys = Object.keys(KIND_LABELS);
  assert.equal(keys.indexOf("police_law_draft"), keys.indexOf("police_law_order") + 1);
  assert.equal(keys.indexOf("tender"), keys.indexOf("police_law_draft") + 1);
});

test("police_law_draft survives filter parsing and rejects look-alike kinds", () => {
  assert.equal(filtersFromQuery("?kind=police_law_draft").kind, "police_law_draft");
  const withQuery = filtersFromQuery("?q=槍砲&kind=police_law_draft");
  assert.equal(withQuery.q, "槍砲");
  assert.equal(withQuery.kind, "police_law_draft");
  assert.equal(filtersFromQuery("?kind=police_law_draft_x").kind, "");
});

test("police_law_draft round-trips through share URLs and is named in empty hints", () => {
  assert.equal(filtersShareSearch({ kind: "police_law_draft" }), "?kind=police_law_draft");
  assert.ok(emptyResultHint({ kind: "police_law_draft" }).includes("目前只查類型「警政署法規草案預告」"));
});
