import assert from "node:assert/strict";
import test from "node:test";

const { KIND_LABELS, siteRecordLines } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));
const { KIND_LABELS: SITE_KIND_LABELS } = await import("../lib/national-search.js");

const EXPECTED = {
  police_law_order: "警政署法規命令",
  police_law_draft: "警政署法規草案預告",
};

test("KIND_LABELS covers police law kinds and stays frozen", () => {
  for (const [kind, label] of Object.entries(EXPECTED)) {
    assert.equal(KIND_LABELS[kind], label);
  }
  assert.equal(Object.isFrozen(KIND_LABELS), true);
});

test("judge labels match the website labels for the same kinds", () => {
  for (const [kind, label] of Object.entries(EXPECTED)) {
    assert.equal(KIND_LABELS[kind], SITE_KIND_LABELS[kind]);
    assert.equal(SITE_KIND_LABELS[kind], label);
  }
});

test("record line shows the Chinese label for police_law_order without the raw id", () => {
  const [line] = siteRecordLines([{ id: 11, kind: "police_law_order" }]);
  assert.ok(line.endsWith(" | 類型 警政署法規命令"));
  assert.ok(!line.includes("police_law_order"));
});

test("record line shows the Chinese label for police_law_draft without the raw id", () => {
  const [line] = siteRecordLines([{ id: 12, kind: "police_law_draft" }]);
  assert.ok(line.endsWith(" | 類型 警政署法規草案預告"));
  assert.ok(!line.includes("police_law_draft"));
});
