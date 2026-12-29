import assert from "node:assert/strict";
import test from "node:test";

const { KIND_LABELS, siteRecordLines } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));
const { KIND_LABELS: SITE_KIND_LABELS } = await import("../lib/national-search.js");

test("KIND_LABELS labels constitutional_judgment and stays frozen", () => {
  assert.equal(KIND_LABELS.constitutional_judgment, "憲法法庭判決");
  assert.equal(KIND_LABELS.constitutional_judgment, SITE_KIND_LABELS.constitutional_judgment);
  assert.equal(Object.isFrozen(KIND_LABELS), true);
});

test("judge KIND_LABELS covers every site kind label", () => {
  for (const [kind, label] of Object.entries(SITE_KIND_LABELS)) {
    assert.ok(Object.hasOwn(KIND_LABELS, kind), `missing judge label for kind: ${kind}`);
    assert.equal(KIND_LABELS[kind], label, `label mismatch for kind: ${kind}`);
  }
});

test("record line shows the Chinese label for constitutional_judgment without the raw id", () => {
  const [line] = siteRecordLines([{ id: 21, kind: "constitutional_judgment" }]);
  assert.ok(line.endsWith(" | 類型 憲法法庭判決"));
  assert.ok(!line.includes("constitutional_judgment"));
});

test("record line falls back to the raw kind for unknown kinds", () => {
  const [line] = siteRecordLines([{ id: 22, kind: "unknown_kind" }]);
  assert.ok(line.endsWith(" | 類型 unknown_kind"));
});
