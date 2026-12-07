import assert from "node:assert/strict";
import test from "node:test";

const { buildJudgePrompt } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));

const r1 = { id: 1, jurisdiction: "臺中市", title: "t", official_url: "https://example.gov.tw/1" };
const r2 = { id: 2, jurisdiction: "臺中市", title: "t", official_url: "https://example.gov.tw/2" };

test("has_next without total reports an at-least hit count", () => {
  const prompt = buildJudgePrompt({ question: "q", site: { total: null, has_next: true, records: [r1, r2] } });
  assert.ok(prompt.includes("命中總數：至少 2（另有更多結果，總數未計算）\n"));
  assert.ok(!prompt.includes("命中總數：2\n"));
});

test("integer total wins over has_next", () => {
  const prompt = buildJudgePrompt({ question: "q", site: { total: 42, total_capped: false, has_next: true, records: [r1] } });
  assert.ok(prompt.includes("命中總數：42\n"));
  assert.ok(!prompt.includes("至少"));
});

test("capped integer total keeps the plus suffix", () => {
  const prompt = buildJudgePrompt({ question: "q", site: { total: 1000, total_capped: true, has_next: true, records: [r1] } });
  assert.ok(prompt.includes("命中總數：1000+\n"));
});

test("missing total without has_next falls back to record count", () => {
  const prompt = buildJudgePrompt({ question: "q", site: { total: null, has_next: false, records: [r1] } });
  assert.ok(prompt.includes("命中總數：1\n"));
});

test("non-integer total is treated as missing", () => {
  const prompt = buildJudgePrompt({ question: "q", site: { total: "42", has_next: false, records: [r1] } });
  assert.ok(prompt.includes("命中總數：1\n"));
  assert.ok(!prompt.includes("命中總數：42"));
});
