import assert from "node:assert/strict";
import test from "node:test";

const { buildJudgePrompt } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));
const { judgeQuestion } = await import(new URL("../../../eval/ask-vs-gpt/judge-runner.mjs", import.meta.url));
const { scoreQuestion } = await import(new URL("../../../eval/ask-vs-gpt/score.mjs", import.meta.url));

test("judge prompt includes Taipei today between question and site results", () => {
  const prompt = buildJudgePrompt({ question: "q", site: { records: [] }, today: "2026-12-07" });
  const line = "今天日期（臺北時間）：2026-12-07";
  assert.ok(prompt.includes(line));
  assert.ok(prompt.indexOf("問題：q") < prompt.indexOf(line));
  assert.ok(prompt.indexOf(line) < prompt.indexOf("【本站結果】"));
});

test("judge prompt omits today when missing or invalid", () => {
  for (const today of [undefined, "2026-1-7", 20261207]) {
    const prompt = buildJudgePrompt({ question: "q", site: { records: [] }, today });
    assert.ok(!prompt.includes("今天日期"));
  }
});

test("judge prompt includes the question date window when valid", () => {
  const prompt = buildJudgePrompt({ question: "q", site: { records: [] }, dateWindow: { from: "2025-12-07", to: "2026-12-07", phrase: "最近" } });
  assert.ok(prompt.includes("問題要求的日期範圍：2025-12-07 至 2026-12-07"));
});

test("judge prompt omits the date window when missing or invalid", () => {
  for (const dateWindow of [null, [], { from: "x", to: "2026-12-07" }]) {
    const prompt = buildJudgePrompt({ question: "q", site: { records: [] }, dateWindow });
    assert.ok(!prompt.includes("問題要求的日期範圍"));
  }
});

test("scoreQuestion passes today and dateWindow to the judge", async () => {
  const calls = [];
  const stub = async (...args) => { calls.push(args); return { verdict: "win", reason: "ok" }; };
  await scoreQuestion(
    { question: "高雄市議會最近對詐騙有什麼提案？", site: { ok: true, records: [{ id: 1, official_url: "https://example.org/1", event_date: "2026-11-01" }] }, gpt: { ok: true, answer: "x" } },
    { now: new Date("2026-12-06T17:00:00Z"), judgeModel: "gemini-2.5-flash", judge: stub },
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0].today, "2026-12-07");
  assert.deepEqual(calls[0][0].dateWindow, { from: "2025-12-07", to: "2026-12-07", phrase: "最近" });
  assert.deepEqual(calls[0][1], { model: "gemini-2.5-flash" });
});

test("judgeQuestion threads today into the judge prompt", async () => {
  let captured;
  const result = await judgeQuestion(
    { question: "q", site: { records: [] }, gptAnswer: "g", mechanical: { fabricated: false }, today: "2026-12-07" },
    { model: "gemini-2.5-flash", run: async (prompt) => { captured = prompt; return '{"verdict":"tie","reason":"r"}'; } },
  );
  assert.equal(result.verdict, "tie");
  assert.ok(captured.includes("今天日期（臺北時間）：2026-12-07"));
});
