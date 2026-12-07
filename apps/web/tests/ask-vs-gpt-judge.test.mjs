import assert from "node:assert/strict";
import test from "node:test";

const { assertCrossFamilyJudge, siteRecordLines, buildJudgePrompt, parseJudgeVerdict } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));

const record = { id: 7, jurisdiction: "臺中市", case_number: "第4屆第2次", event_date: "2026-11-01", title: "加強詐騙防制", official_url: "https://tccc.gov.tw/7", proposer: "王小明" };
const line = "[7] 臺中市 | 第4屆第2次 | 2026-11-01 | 加強詐騙防制 | https://tccc.gov.tw/7";

test("judge model must be from a different family", () => {
  for (const model of ["gemini-2.5-pro", "kilo/qwen3-coder:free", "agy-gemini"]) assert.equal(assertCrossFamilyJudge(model), true);
  for (const model of ["gpt-5", "openai/gpt-4o", "codex", "MiniMax-M2", "o3", "o4-mini"]) assert.throws(() => assertCrossFamilyJudge(model), { message: `JUDGE_SAME_FAMILY: ${model}` });
  for (const model of ["", undefined, "  "]) assert.throws(() => assertCrossFamilyJudge(model), { message: "JUDGE_MODEL_MISSING" });
});

test("record lines include only permitted fields and respect limits", () => {
  assert.deepEqual(siteRecordLines([record]), [line]);
  assert.deepEqual(siteRecordLines([{ id: 8 }]), ["[8] - | - | - | - | -"]);
  assert.deepEqual(siteRecordLines(null), []);
  assert.equal(siteRecordLines(Array(25).fill(record)).length, 20);
  assert.equal(siteRecordLines([{ id: 1, title: "x".repeat(200) }])[0], `[1] - | - | - | ${"x".repeat(120)} | -`);
  assert.equal(siteRecordLines([record, record], { limit: 1 }).length, 1);
});

test("prompt includes evaluation context without personal fields", () => {
  const prompt = buildJudgePrompt({ question: "有什麼提案？", site: { total: 42, total_capped: true, records: [record] }, gptAnswer: "GPT 的回答", mechanical: { date_check: "fail", fabricated: false, out_of_window: 1, undated: 0 } });
  for (const value of ["有什麼提案？", "命中總數：42+", line, "date_check=fail", "GPT 的回答", "答對", "完整度", "引用可點且正確", "新鮮度", '"verdict"']) assert.ok(prompt.includes(value));
  assert.ok(!prompt.includes("王小明"));
  const longPrompt = buildJudgePrompt({ question: "q", site: { records: [] }, gptAnswer: "x".repeat(5000) });
  assert.ok(longPrompt.includes("x".repeat(4000)));
  assert.ok(!longPrompt.includes("x".repeat(4001)));
  assert.ok(buildJudgePrompt({ question: "q", site: { total: null, records: [record] } }).includes("命中總數：1\n"));
  assert.ok(buildJudgePrompt({ question: "q", site: { records: [] } }).includes("(GPT 無回答)"));
});

test("verdict parser selects the last valid object and applies the override", () => {
  assert.deepEqual(parseJudgeVerdict('分析…{"verdict":"WIN","reason":"較完整"}'), { verdict: "win", reason: "較完整", overridden: null });
  assert.deepEqual(parseJudgeVerdict('{"verdict":"loss"} {"verdict":" TIE ","reason":"相同"} {"verdict":"maybe"}'), { verdict: "tie", reason: "相同", overridden: null });
  for (const text of ["no json", '{"verdict":"maybe"}', undefined]) assert.throws(() => parseJudgeVerdict(text), { message: "JUDGE_UNPARSEABLE" });
  assert.deepEqual(parseJudgeVerdict('{"verdict":"win","reason":"較完整"}', { fabricated: true }), { verdict: "loss", reason: "較完整", overridden: "fabricated" });
  assert.equal(parseJudgeVerdict(JSON.stringify({ verdict: "win", reason: "x".repeat(350) })).reason.length, 300);
});
