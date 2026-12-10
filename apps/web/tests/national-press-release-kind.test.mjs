import assert from "node:assert/strict";
import test from "node:test";
import { KIND_LABELS, filtersFromQuery, emptyResultHint } from "../lib/national-search.js";

test("police_press_release is labelled 警政署新聞稿 and the kind map stays frozen", () => {
  assert.equal(KIND_LABELS.police_press_release, "警政署新聞稿");
  assert.equal(Object.isFrozen(KIND_LABELS), true);
});

test("police_press_release sits right after stats_bulletin in the kind map order", () => {
  const keys = Object.keys(KIND_LABELS);
  assert.equal(keys.indexOf("police_press_release"), keys.indexOf("stats_bulletin") + 1);
});

test("filtersFromQuery accepts kind=police_press_release and keeps it in shared links", () => {
  assert.equal(filtersFromQuery("?kind=police_press_release").kind, "police_press_release");
  const filters = filtersFromQuery("?q=詐騙&kind=police_press_release");
  assert.equal(filters.q, "詐騙");
  assert.equal(filters.kind, "police_press_release");
});

test("unknown kinds are still dropped", () => {
  assert.equal(filtersFromQuery("?kind=police_press_release_x").kind, "");
});

test("empty-result hint names the police_press_release label", () => {
  assert.ok(emptyResultHint({ kind: "police_press_release" }).includes("目前只查類型「警政署新聞稿」"));
});
