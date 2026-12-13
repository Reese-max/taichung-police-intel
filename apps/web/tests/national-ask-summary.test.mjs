import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { validateAskAnswer, validateAskResponse } from "../lib/national-search.js";

const base = {
  parser: { kind: "llm" },
  filters: { q: "詐騙" },
  notice: "請查證",
  records: [{ id: 1, title: "詐騙", official_url: "https://example.org/1" }],
};

const answer = {
  as_of: "2026-12-06",
  sentences: [
    { text: " 共找到 3 筆 ", record_ids: [1, 0, -2, "3", 2.5, 4] },
    null,
    { text: "  " },
    { text: 5 },
  ],
};

test("validateAskResponse keeps a sanitized answer", () => {
  const result = validateAskResponse({ ...base, answer });
  assert.deepEqual(result.answer, {
    as_of: "2026-12-06",
    sentences: [{ text: "共找到 3 筆", record_ids: [1, 4] }],
  });
});

test("missing or malformed answers become null without throwing", () => {
  assert.equal(validateAskResponse({ ...base }).answer, null);
  assert.equal(validateAskResponse({ ...base, answer: "x" }).answer, null);
  assert.equal(validateAskResponse({ ...base, answer: { sentences: "x" } }).answer, null);
  assert.equal(validateAskResponse({ ...base, answer: { sentences: [null, { text: " " }, { text: 7 }] } }).answer, null);
});

test("as_of must be YYYY-MM-DD; sentence count and text length are capped", () => {
  const result = validateAskResponse({ ...base, answer: { as_of: "2026/12/06", sentences: [{ text: "a" }] } });
  assert.deepEqual(result.answer, { as_of: null, sentences: [{ text: "a", record_ids: [] }] });

  const seven = validateAskResponse({
    ...base,
    answer: { sentences: Array.from({ length: 7 }, (_, index) => ({ text: `第 ${index + 1} 句` })) },
  });
  assert.equal(seven.answer.sentences.length, 7);

  const fifteen = validateAskResponse({
    ...base,
    answer: { sentences: Array.from({ length: 15 }, (_, index) => ({ text: `第 ${index + 1} 句` })) },
  });
  assert.equal(fifteen.answer.sentences.length, 12);

  const long = validateAskResponse({ ...base, answer: { sentences: [{ text: "字".repeat(400) }] } });
  assert.equal(long.answer.sentences[0].text, "字".repeat(400));
});

test("validateAskAnswer is exported and validates the answer directly", () => {
  assert.equal(typeof validateAskAnswer, "function");
  assert.deepEqual(validateAskAnswer(answer), {
    as_of: "2026-12-06",
    sentences: [{ text: "共找到 3 筆", record_ids: [1, 4] }],
  });
});

test("national page renders the one-sentence answer and record anchor ids", async () => {
  const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
  assert.ok(page.includes('className="national-answer"'));
  assert.ok(page.includes("national-record-${row.id}"));
  assert.ok(page.includes("資料截至"));
  assert.ok(page.includes("previous.answer"));
});
