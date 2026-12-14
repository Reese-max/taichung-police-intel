import assert from "node:assert/strict";
import test from "node:test";

const { buildJudgePrompt, judgeRecords } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));

const records = Array.from({ length: 25 }, (_, i) => {
  const n = i + 1;
  return { id: n, jurisdiction: "臺中市", title: "紀錄" + n, event_date: "2026-10-01", official_url: "https://example.org/" + n };
});

const recordLines = (prompt) => prompt.split("\n").filter((line) => /^\[\d+\] /.test(line));
const promptFor = (sentences, list = records) => buildJudgePrompt({
  question: "q",
  site: { records: list, answer: { as_of: "2026-12-01", sentences } },
  gptAnswer: "x",
  mechanical: {},
});
const expectedLine = (n) => `[${n}] 臺中市 | - | 2026-10-01 | 紀錄${n} | https://example.org/${n}`;

test("cited records beyond the first 20 reach the judge prompt", () => {
  const prompt = promptFor([{ text: "甲", record_ids: [23] }]);
  const lines = recordLines(prompt);
  assert.ok(lines.some((line) => line.startsWith("[23] ")));
  for (let n = 1; n <= 20; n += 1) assert.ok(lines.some((line) => line.startsWith(`[${n}] `)));
  for (const n of [21, 22, 24, 25]) assert.ok(!lines.some((line) => line.startsWith(`[${n}] `)));
});

test("cited extra records appear after the first 20 and before the summary", () => {
  const lines = promptFor([{ text: "甲", record_ids: [23] }]).split("\n");
  const index20 = lines.findIndex((line) => line.startsWith("[20] "));
  const index23 = lines.findIndex((line) => line.startsWith("[23] "));
  const indexSummary = lines.indexOf("【本站摘要】");
  assert.ok(index20 !== -1 && index23 !== -1 && indexSummary !== -1);
  assert.ok(index23 > index20);
  assert.ok(index23 < indexSummary);
});

test("each cited record appears exactly once even across sentences", () => {
  const lines = recordLines(promptFor([{ text: "甲", record_ids: [5, 23, 23] }, { text: "乙", record_ids: [23] }]));
  assert.equal(lines.filter((line) => line.startsWith("[5] ")).length, 1);
  assert.equal(lines.filter((line) => line.startsWith("[23] ")).length, 1);
});

test("a cited id missing from the records adds no line and does not throw", () => {
  const lines = recordLines(promptFor([{ text: "甲", record_ids: [99] }]));
  assert.equal(lines.length, 20);
  assert.ok(!lines.some((line) => line.startsWith("[99] ")));
});

test("with fewer records than the limit and no sentences, lines match in order", () => {
  const lines = recordLines(promptFor([], records.slice(0, 3)));
  assert.deepEqual(lines, [expectedLine(1), expectedLine(2), expectedLine(3)]);
});

test("judgeRecords keeps head order then cited extras in record order", () => {
  assert.deepEqual(
    judgeRecords(records, [{ record_ids: [25, 21] }]).map((r) => r.id),
    [...Array.from({ length: 20 }, (_, i) => i + 1), 21, 25],
  );
  assert.deepEqual(judgeRecords(null, null), []);
});
