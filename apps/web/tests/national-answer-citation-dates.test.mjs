import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { answerCitations } from "../lib/national-search.js";

test("answerCitations labels each cited id with its record date", () => {
  assert.deepEqual(answerCitations([3, 1], [
    { id: 1, event_date: "2025-03-04" },
    { id: 3, event_date: null },
  ]), [
    { id: 3, dateLabel: "官方未提供日期" },
    { id: 1, dateLabel: "2025-03-04" },
  ]);
});

test("answerCitations returns null dateLabel when no record matches", () => {
  assert.deepEqual(answerCitations([9], [{ id: 1, event_date: "2025-01-01" }]), [
    { id: 9, dateLabel: null },
  ]);
});

test("answerCitations trims dates and marks blank dates as missing", () => {
  assert.deepEqual(answerCitations([1, 2], [
    { id: 1, event_date: "  " },
    { id: 2, event_date: " 2024-01-02 " },
  ]), [
    { id: 1, dateLabel: "官方未提供日期" },
    { id: 2, dateLabel: "2024-01-02" },
  ]);
});

test("answerCitations drops duplicates and caps at five", () => {
  assert.deepEqual(answerCitations([1, 1, 2, 3, 4, 5, 6, 7], []).map(citation => citation.id), [1, 2, 3, 4, 5]);
});

test("answerCitations handles non-array inputs", () => {
  assert.deepEqual(answerCitations(null, []), []);
  assert.deepEqual(answerCitations("x", []), []);
  assert.deepEqual(answerCitations([1], null), [{ id: 1, dateLabel: null }]);
});

test("national page renders citation dates next to each cited id", () => {
  const source = readFileSync(new URL("../app/national/page.js", import.meta.url), "utf8");
  assert.ok(source.includes("answerCitations(sentence.record_ids, results.records)"));
  assert.ok(!source.includes("sentence.record_ids.slice(0, 5).map("));
});
