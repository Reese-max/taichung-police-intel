import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion } from "../../../eval/ask-vs-gpt/score.mjs";

const now = new Date("2026-12-07T00:00:00Z");
const judgeModel = "gemini-2.5-flash";
const question = "臺中市議會對監視器有什麼提案？";
const site = { ok: true, records: [{ id: 1, official_url: "https://example.org/1", event_date: "2026-11-01" }], answer: null };
const gpt = { ok: true, answer: "GPT 答案" };

function recordingSleep() {
  const sleeps = [];
  const sleep = (ms) => { sleeps.push(ms); return Promise.resolve(); };
  return { sleep, sleeps };
}

function scriptedJudge(steps) {
  const judge = () => {
    const step = steps[Math.min(judge.calls, steps.length - 1)];
    judge.calls++;
    if (step instanceof Error) throw step;
    return step;
  };
  judge.calls = 0;
  return judge;
}

test("a JUDGE_EXIT error is retried once and a success scores normally", async () => {
  const judge = scriptedJudge([new Error("JUDGE_EXIT_1: quota"), { verdict: "win", reason: "ok" }]);
  const { sleep, sleeps } = recordingSleep();
  const result = await scoreQuestion({ question, site, gpt }, { now, judgeModel, judge, sleep });
  assert.equal(result.verdict, "win");
  assert.equal(judge.calls, 2);
  assert.deepEqual(sleeps, [10000]);
  assert.equal(result.judge_retried, true);
});

test("a second JUDGE_EXIT error returns judge_error with judge_retried", async () => {
  const judge = scriptedJudge([new Error("JUDGE_EXIT_1: quota")]);
  const { sleep, sleeps } = recordingSleep();
  const result = await scoreQuestion({ question, site, gpt }, { now, judgeModel, judge, sleep });
  assert.equal(result.verdict, "invalid");
  assert.equal(result.reason, "judge_error: JUDGE_EXIT_1: quota");
  assert.equal(judge.calls, 2);
  assert.deepEqual(sleeps, [10000]);
  assert.equal(result.judge_retried, true);
});

test("a non-JUDGE_EXIT error is not retried", async () => {
  const judge = scriptedJudge([new Error("JUDGE_TIMEOUT")]);
  const { sleep, sleeps } = recordingSleep();
  const result = await scoreQuestion({ question, site, gpt }, { now, judgeModel, judge, sleep });
  assert.equal(result.verdict, "invalid");
  assert.equal(result.reason, "judge_error: JUDGE_TIMEOUT");
  assert.equal(judge.calls, 1);
  assert.deepEqual(sleeps, []);
  assert.equal("judge_retried" in result, false);
});

test("a first-try success is not retried and has no judge_retried key", async () => {
  const judge = scriptedJudge([{ verdict: "tie", reason: "ok" }]);
  const { sleep, sleeps } = recordingSleep();
  const result = await scoreQuestion({ question, site, gpt }, { now, judgeModel, judge, sleep });
  assert.equal(result.verdict, "tie");
  assert.equal(judge.calls, 1);
  assert.deepEqual(sleeps, []);
  assert.equal("judge_retried" in result, false);
});
