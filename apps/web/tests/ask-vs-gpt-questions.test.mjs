import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const EXPECTED_KEYS = ["category", "gpt_baseline", "id", "jurisdiction", "origin", "question"];
// 2026-12-07 XISX: the set now asks what a police department's council-liaison staff needs before a session (六都).
const CATEGORIES = ["councilor_history", "agency_answer", "followup", "forecast"];
const JURISDICTIONS = ["臺北市", "新北市", "桃園市", "臺中市", "臺南市", "高雄市"];

const text = await readFile(new URL("../../../eval/ask-vs-gpt/questions.jsonl", import.meta.url), "utf8");
const lines = text.split("\n");
if (lines[lines.length - 1] === "") lines.pop();
const rows = lines.map((line) => JSON.parse(line));

test("ask-vs-gpt question set has a valid schema", () => {
  assert.ok(rows.length >= 30, `expected at least 30 rows, got ${rows.length}`);

  const ids = new Set();
  const questions = new Set();
  const categoryCounts = new Map();

  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), EXPECTED_KEYS, `unexpected keys on ${row.id}`);

    assert.match(row.id, /^Q\d{2}$/, `bad id ${row.id}`);
    assert.ok(!ids.has(row.id), `duplicate id ${row.id}`);
    ids.add(row.id);

    assert.equal(typeof row.question, "string", `question on ${row.id} must be a string`);
    assert.equal(row.question, row.question.trim(), `question on ${row.id} has surrounding whitespace`);
    assert.ok(row.question.length > 0, `empty question on ${row.id}`);
    assert.ok(!questions.has(row.question), `duplicate question ${row.question}`);
    questions.add(row.question);

    assert.ok(CATEGORIES.includes(row.category), `bad category ${row.category} on ${row.id}`);
    categoryCounts.set(row.category, (categoryCounts.get(row.category) ?? 0) + 1);

    if (row.question.includes("六都")) {
      assert.equal(row.jurisdiction, null, `${row.id} asks about 六都 and must have a null jurisdiction`);
    } else {
      assert.ok(JURISDICTIONS.includes(row.jurisdiction), `bad jurisdiction ${row.jurisdiction} on ${row.id}`);
      assert.ok(
        row.question.includes(row.jurisdiction.slice(0, 2)),
        `${row.id} question should mention ${row.jurisdiction}`,
      );
    }

    assert.ok(
      row.origin === "known_failure" || row.origin === "drafted",
      `bad origin ${row.origin} on ${row.id}`,
    );

    assert.ok(
      row.gpt_baseline === null ||
        (typeof row.gpt_baseline === "object" && !Array.isArray(row.gpt_baseline)),
      `gpt_baseline on ${row.id} must be null or a plain object`,
    );
  }

  for (const category of CATEGORIES) {
    assert.ok(
      (categoryCounts.get(category) ?? 0) >= 5,
      `category ${category} has fewer than 5 rows`,
    );
  }
});
