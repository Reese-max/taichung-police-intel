import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { answerKindLabel, validateAskAnswer, validateAskResponse } from "../lib/national-search.js";

test("validateAskAnswer keeps kind when it is llm", () => {
  assert.deepEqual(validateAskAnswer({ as_of: "2026-12-06", kind: "llm", sentences: [{ text: "a", record_ids: [1] }] }), {
    as_of: "2026-12-06",
    sentences: [{ text: "a", record_ids: [1] }],
    kind: "llm",
  });
});

test("validateAskAnswer keeps kind when it is template", () => {
  const result = validateAskAnswer({ as_of: "2026-12-06", kind: "template", sentences: [{ text: "a", record_ids: [1] }] });
  assert.equal(result.kind, "template");
});

test("validateAskAnswer drops kind for any other value", () => {
  for (const answer of [
    { as_of: "2026-12-06", kind: "x", sentences: [{ text: "a", record_ids: [1] }] },
    { as_of: "2026-12-06", kind: 1, sentences: [{ text: "a", record_ids: [1] }] },
    { as_of: "2026-12-06", sentences: [{ text: "a", record_ids: [1] }] },
  ]) {
    assert.equal(Object.hasOwn(validateAskAnswer(answer), "kind"), false);
  }
});

test("validateAskResponse carries answer.kind through", () => {
  const result = validateAskResponse({
    parser: { kind: "rules" },
    filters: { q: "詐騙" },
    notice: "n",
    records: [{ id: 1, title: "t", official_url: "https://example.org/1" }],
    answer: { kind: "llm", sentences: [{ text: "a", record_ids: [1] }] },
  });
  assert.equal(result.answer.kind, "llm");
});

test("answerKindLabel maps known kinds and is empty otherwise", () => {
  assert.equal(answerKindLabel("llm"), "AI 整理（已逐句核對）");
  assert.equal(answerKindLabel("template"), "範本回答");
  assert.equal(answerKindLabel(undefined), "");
  assert.equal(answerKindLabel("rules"), "");
  assert.equal(answerKindLabel(null), "");
});

test("national page renders the answer kind label", async () => {
  const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
  assert.ok(page.includes("answerKindLabel(results.answer.kind)"));
  assert.ok(page.includes("national-answer-kind"));
});
