import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion } from "../../../eval/ask-vs-gpt/score.mjs";

const now = new Date("2026-12-07T04:00:00Z");
const judgeModel = "gemini-2.5-pro";
const question = "高雄市議會最近對詐騙有什麼提案？";
const site = { ok: true, total: 1, total_capped: false, records: [{ id: 7, jurisdiction: "高雄市", case_number: "A1", event_date: "2026-11-01", title: "詐騙防制", official_url: "https://example.gov.tw/a" }] };
const gpt = { ok: true, answer: "GPT 答案" };

function fakeJudge(result, error) {
  const calls = [];
  const judge = (...args) => { calls.push(args); if (error) throw error; return result; };
  return { judge, calls };
}

test("missing judge model is invalid not_judged and never calls the judge", async () => {
  const fake = fakeJudge({ verdict: "win", reason: "完整" });
  const result = await scoreQuestion({ question, site, gpt }, { now, judge: fake.judge });
  assert.equal(result.verdict, "invalid");
  assert.equal(result.reason, "not_judged");
  assert.equal(result.fabricated, false);
  assert.equal(result.judge_model, null);
  assert.equal(fake.calls.length, 0);
});

test("a throwing judge is invalid judge_error", async () => {
  const fake = fakeJudge(null, new Error("JUDGE_TIMEOUT"));
  const result = await scoreQuestion({ question, site, gpt }, { now, judgeModel, judge: fake.judge });
  assert.equal(result.verdict, "invalid");
  assert.equal(result.reason, "judge_error: JUDGE_TIMEOUT");
  assert.equal(result.judge_model, judgeModel);
  assert.equal(result.fabricated, false);
});

test("a judge verdict outside win/tie/loss is invalid judge_bad_verdict", async () => {
  const fake = fakeJudge({ verdict: "maybe", reason: "x" });
  const result = await scoreQuestion({ question, site, gpt }, { now, judgeModel, judge: fake.judge });
  assert.equal(result.verdict, "invalid");
  assert.equal(result.reason, "judge_bad_verdict");
});

test("a judge resolving null is invalid judge_bad_verdict", async () => {
  const fake = fakeJudge(null);
  const result = await scoreQuestion({ question, site, gpt }, { now, judgeModel, judge: fake.judge });
  assert.equal(result.verdict, "invalid");
  assert.equal(result.reason, "judge_bad_verdict");
});

test("a non-plain judge result with a valid verdict is invalid judge_bad_verdict", async () => {
  const fake = fakeJudge(Object.assign(new Date("2026-12-07T00:00:00Z"), { verdict: "win", reason: "x" }));
  const result = await scoreQuestion({ question, site, gpt }, { now, judgeModel, judge: fake.judge });
  assert.equal(result.verdict, "invalid");
  assert.equal(result.reason, "judge_bad_verdict");
});

test("a judge tie verdict still passes through", async () => {
  const fake = fakeJudge({ verdict: "tie", reason: "平手" });
  const result = await scoreQuestion({ question, site, gpt }, { now, judgeModel, judge: fake.judge });
  assert.equal(result.verdict, "tie");
  assert.equal(result.reason, "平手");
});

test("site error is still a loss even with a judge model", async () => {
  const fake = fakeJudge({ verdict: "win", reason: "完整" });
  const result = await scoreQuestion({ question, site: { ok: false, error: "HTTP_500" }, gpt }, { now, judgeModel, judge: fake.judge });
  assert.equal(result.verdict, "loss");
  assert.equal(result.reason, "site_error");
});

test("fabricated records are still a loss", async () => {
  const fake = fakeJudge({ verdict: "win", reason: "完整" });
  const badSite = { ok: true, total: 1, total_capped: false, records: [{ ...site.records[0], official_url: "http://x" }] };
  const result = await scoreQuestion({ question, site: badSite, gpt }, { now, judgeModel, judge: fake.judge });
  assert.equal(result.verdict, "loss");
  assert.equal(result.reason, "fabricated");
  assert.equal(result.fabricated, true);
});
