import assert from "node:assert/strict";
import test from "node:test";

const { buildJudgePrompt } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));

test("buildJudgePrompt flags a gpt answer with no links before the gpt answer section", () => {
  const prompt = buildJudgePrompt({ question: "q", site: { records: [] }, gptAnswer: "高雄市議會有提案", mechanical: { fabricated: false } });
  const line = "GPT 回答沒有附任何連結，其中的說法視為未引用、無法查證。";
  assert.ok(prompt.includes(line));
  assert.ok(prompt.indexOf(line) < prompt.indexOf("【GPT 回答】"));
});

test("buildJudgePrompt does not flag a gpt answer that has links", () => {
  const prompt = buildJudgePrompt({ question: "q", site: { records: [] }, gptAnswer: "見 https://a.gov.tw/x", mechanical: { fabricated: false } });
  assert.ok(!prompt.includes("GPT 回答沒有附任何連結"));
});

test("buildJudgePrompt does not flag a missing or blank gpt answer", () => {
  for (const gptAnswer of [null, "", "   "]) {
    const prompt = buildJudgePrompt({ question: "q", site: { records: [] }, gptAnswer, mechanical: { fabricated: false } });
    assert.ok(!prompt.includes("GPT 回答沒有附任何連結"));
  }
});

test("buildJudgePrompt no-link flag does not include the gpt_links phrase", () => {
  const prompt = buildJudgePrompt({ question: "q", site: { records: [] }, gptAnswer: "高雄市議會有提案", mechanical: { fabricated: false } });
  assert.ok(!prompt.includes("GPT 引用連結檢查"));
});
