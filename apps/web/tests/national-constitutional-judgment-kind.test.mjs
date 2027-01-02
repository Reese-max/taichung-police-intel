import assert from "node:assert/strict";
import test from "node:test";
import { KIND_LABELS, filtersFromQuery, filtersShareSearch, emptyResultHint } from "../lib/national-search.js";
import { chatSourceDetails } from "../lib/national-chat.js";

test("KIND_LABELS keeps constitutional_judgment right before constitutional_interpretation", () => {
  assert.equal(KIND_LABELS.constitutional_judgment, "憲法法庭判決");
  assert.equal(Object.isFrozen(KIND_LABELS), true);
  const keys = Object.keys(KIND_LABELS);
  assert.equal(keys.at(-1), "constitutional_interpretation");
  assert.equal(keys.at(-2), "constitutional_judgment");
  assert.equal(keys.at(-3), "missing_person_statistic");
});

test("filtersFromQuery accepts constitutional_judgment and rejects look-alike kinds", () => {
  assert.equal(filtersFromQuery("?kind=constitutional_judgment").kind, "constitutional_judgment");
  const both = filtersFromQuery("?q=集會遊行&kind=constitutional_judgment");
  assert.equal(both.q, "集會遊行");
  assert.equal(both.kind, "constitutional_judgment");
  for (const kind of ["constitutional_judgment_x", "constitutional", "constitutional_judgments", "CONSTITUTIONAL_JUDGMENT"]) {
    assert.equal(filtersFromQuery(`?kind=${kind}`).kind, "");
  }
});

test("filtersShareSearch keeps the constitutional_judgment kind", () => {
  assert.equal(filtersShareSearch({ kind: "constitutional_judgment" }), "?kind=constitutional_judgment");
});

test("emptyResultHint names the constitutional_judgment label", () => {
  assert.match(emptyResultHint({ kind: "constitutional_judgment" }), /目前只查類型「憲法法庭判決」/);
});

test("chatSourceDetails labels constitutional_judgment records", () => {
  const details = chatSourceDetails({ id: 7, title: "警察職權行使法案" }, [{ id: 7, kind: "constitutional_judgment" }]);
  assert.equal(details.kindLabel, "憲法法庭判決");
});
