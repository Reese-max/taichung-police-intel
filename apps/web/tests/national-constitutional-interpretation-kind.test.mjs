import assert from "node:assert/strict";
import test from "node:test";
import { KIND_LABELS, filtersFromQuery, filtersShareSearch, emptyResultHint } from "../lib/national-search.js";
import { chatSourceDetails } from "../lib/national-chat.js";

const { KIND_LABELS: JUDGE_KIND_LABELS } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));

test("KIND_LABELS has constitutional_interpretation as the last frozen entry", () => {
  assert.equal(KIND_LABELS.constitutional_interpretation, "大法官解釋");
  assert.equal(Object.isFrozen(KIND_LABELS), true);
  const keys = Object.keys(KIND_LABELS);
  assert.equal(keys.at(-1), "constitutional_interpretation");
  assert.equal(keys.at(-2), "constitutional_judgment");
});

test("filtersFromQuery accepts constitutional_interpretation and rejects look-alike kinds", () => {
  assert.equal(filtersFromQuery("?kind=constitutional_interpretation").kind, "constitutional_interpretation");
  const both = filtersFromQuery("?q=警察&kind=constitutional_interpretation");
  assert.equal(both.q, "警察");
  assert.equal(both.kind, "constitutional_interpretation");
  for (const kind of ["constitutional_interpretations", "constitutional_interp", "CONSTITUTIONAL_INTERPRETATION", "interpretation"]) {
    assert.equal(filtersFromQuery(`?kind=${kind}`).kind, "");
  }
});

test("filtersShareSearch keeps the constitutional_interpretation kind", () => {
  assert.equal(filtersShareSearch({ kind: "constitutional_interpretation" }), "?kind=constitutional_interpretation");
});

test("emptyResultHint names the constitutional_interpretation label", () => {
  assert.match(emptyResultHint({ kind: "constitutional_interpretation" }), /目前只查類型「大法官解釋」/);
});

test("chatSourceDetails labels constitutional_interpretation records", () => {
  const details = chatSourceDetails({ id: 9, title: "釋字第535號" }, [{ id: 9, kind: "constitutional_interpretation" }]);
  assert.equal(details.kindLabel, "大法官解釋");
});

test("judge KIND_LABELS labels constitutional_interpretation with the site label", () => {
  assert.equal(JUDGE_KIND_LABELS.constitutional_interpretation, "大法官解釋");
  assert.equal(JUDGE_KIND_LABELS.constitutional_interpretation, KIND_LABELS.constitutional_interpretation);
});
