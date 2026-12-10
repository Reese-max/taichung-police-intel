import assert from "node:assert/strict";
import test from "node:test";
import { KIND_LABELS, filtersFromQuery, emptyResultHint } from "../lib/national-search.js";

test("stats_bulletin is labelled 警政統計通報 and the kind map stays frozen", () => {
  assert.equal(KIND_LABELS.stats_bulletin, "警政統計通報");
  assert.equal(Object.isFrozen(KIND_LABELS), true);
});

test("stats_bulletin sits right after council_qa in the kind map order", () => {
  const keys = Object.keys(KIND_LABELS);
  assert.equal(keys.indexOf("stats_bulletin"), keys.indexOf("council_qa") + 1);
});

test("filtersFromQuery accepts kind=stats_bulletin and keeps it in shared links", () => {
  assert.equal(filtersFromQuery("?kind=stats_bulletin").kind, "stats_bulletin");
  const filters = filtersFromQuery("?q=失蹤人口&kind=stats_bulletin");
  assert.equal(filters.q, "失蹤人口");
  assert.equal(filters.kind, "stats_bulletin");
});

test("unknown kinds are still dropped", () => {
  assert.equal(filtersFromQuery("?kind=stats_bulletin_x").kind, "");
});

test("empty-result hint names the stats_bulletin label", () => {
  assert.ok(emptyResultHint({ kind: "stats_bulletin" }).includes("目前只查類型「警政統計通報」"));
});
