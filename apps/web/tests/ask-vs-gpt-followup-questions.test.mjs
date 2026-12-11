import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { readQuestions } from "../../../eval/ask-vs-gpt/run.mjs";

const text = await readFile(new URL("../../../eval/ask-vs-gpt/questions.jsonl", import.meta.url), "utf8");
const lines = text.split("\n");
if (lines[lines.length - 1] === "") lines.pop();
const rows = lines.map((line) => JSON.parse(line));
const historyRows = rows.filter((row) => Object.hasOwn(row, "history"));

test("ask-vs-gpt question set has follow-up rows with history", () => {
  assert.ok(historyRows.length >= 5, `expected at least 5 rows with history, got ${historyRows.length}`);
});

test("ask-vs-gpt history rows have well-formed history and question", () => {
  for (const row of historyRows) {
    assert.ok(Array.isArray(row.history), `history on ${row.id} must be an array`);
    assert.ok(row.history.length >= 1 && row.history.length <= 3, `history on ${row.id} must have 1-3 items`);
    for (const item of row.history) {
      assert.equal(typeof item, "string", `history item on ${row.id} must be a string`);
      assert.equal(item, item.trim(), `history item on ${row.id} has surrounding whitespace`);
      assert.ok(item.length > 0, `empty history item on ${row.id}`);
      assert.ok(item.length <= 200, `history item on ${row.id} exceeds 200 chars`);
      assert.ok(!/[\r\n]/.test(item), `history item on ${row.id} must not contain newlines`);
    }
    assert.equal(typeof row.question, "string", `question on ${row.id} must be a string`);
    assert.ok(row.question.length <= 200, `question on ${row.id} exceeds 200 chars`);
  }
});

test("ask-vs-gpt history rows cover at least 3 categories", () => {
  const categories = new Set(historyRows.map((row) => row.category));
  assert.ok(categories.size >= 3, `expected at least 3 distinct categories on history rows, got ${categories.size}`);
});

test("readQuestions parses history rows unchanged", () => {
  const parsed = readQuestions(text);
  const byId = new Map(parsed.map((row) => [row.id, row]));
  for (const row of historyRows) {
    const parsedRow = byId.get(row.id);
    assert.ok(parsedRow, `readQuestions dropped row ${row.id}`);
    assert.deepEqual(parsedRow.history, row.history, `history mismatch on ${row.id}`);
  }
});

test("no history string repeats its own question", () => {
  for (const row of historyRows) {
    for (const item of row.history) {
      assert.notEqual(item, row.question, `history item on ${row.id} duplicates its question`);
    }
  }
});
