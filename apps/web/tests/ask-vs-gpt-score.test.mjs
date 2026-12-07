import assert from "node:assert/strict";
import test from "node:test";
import { checkSiteRecords, questionDateWindow } from "../../../eval/ask-vs-gpt/mechanical.mjs";
import { scoreQuestion } from "../../../eval/ask-vs-gpt/score.mjs";

const now = new Date("2026-12-07T04:00:00Z");
const judgeModel = "gemini-2.5-pro";
const question = "高雄市議會最近對詐騙有什麼提案？";
const goodRecord = { id: 7, jurisdiction: "高雄市", case_number: "A1", event_date: "2026-11-01", title: "詐騙防制", official_url: "https://example.gov.tw/a" };
const site = { ok: true, total: 1, total_capped: false, records: [goodRecord] };
const gpt = { ok: true, answer: "GPT 答案" };

function fakeJudge(result, error) {
  const calls = [];
  const judge = (...args) => { calls.push(args); if (error) throw error; return result; };
  return { judge, calls };
}

test("site error returns a loss without judging", async () => {
  const fake = fakeJudge({ verdict: "win", reason: "完整" });
  const result = await scoreQuestion({ question, site: { ok: false, error: "HTTP_500" }, gpt }, { now, judgeModel, judge: fake.judge });
  assert.equal(result.verdict, "loss");
  assert.equal(result.reason, "site_error");
  assert.equal(result.mechanical, null);
  assert.equal(result.fabricated, false);
  assert.equal(result.judge_model, null);
  assert.equal(fake.calls.length, 0);
});

test("fabricated records lose before judging", async () => {
  const fake = fakeJudge({ verdict: "win", reason: "完整" });
  const badSite = { ok: true, total: 1, total_capped: false, records: [{ ...goodRecord, official_url: "http://x" }] };
  const result = await scoreQuestion({ question, site: badSite, gpt }, { now, judgeModel, judge: fake.judge });
  assert.equal(result.verdict, "loss");
  assert.equal(result.reason, "fabricated");
  assert.equal(result.fabricated, true);
  assert.equal(result.mechanical.bad_url, 1);
  assert.equal(fake.calls.length, 0);
});

test("missing judge model returns not_judged with mechanical results", async () => {
  const fake = fakeJudge({ verdict: "win", reason: "完整" });
  const result = await scoreQuestion({ question, site, gpt }, { now, judge: fake.judge });
  assert.equal(result.verdict, "invalid");
  assert.equal(result.reason, "not_judged");
  assert.equal(result.mechanical.date_check, "pass");
  assert.equal(result.judge_model, null);
  assert.equal(fake.calls.length, 0);
});

test("a judged question returns the judge verdict and arguments", async () => {
  const fake = fakeJudge({ verdict: "win", reason: "完整", overridden: null, judge_model: judgeModel });
  const result = await scoreQuestion({ question, site, gpt }, { now, judgeModel, judge: fake.judge });
  const mechanical = checkSiteRecords(site.records, questionDateWindow(question, now));
  assert.deepEqual(result, { verdict: "win", reason: "完整", fabricated: false, mechanical, judge_model: judgeModel });
  assert.equal(fake.calls.length, 1);
  assert.equal(fake.calls[0][0].question, question);
  assert.equal(fake.calls[0][0].site, site);
  assert.equal(fake.calls[0][0].gptAnswer, "GPT 答案");
  assert.deepEqual(fake.calls[0][1], { model: judgeModel });
});

test("a failed GPT answer is still judged with a null gptAnswer", async () => {
  const fake = fakeJudge({ verdict: "win", reason: "本站較完整" });
  const result = await scoreQuestion({ question, site, gpt: { ok: false, error: "CODEX_TIMEOUT" } }, { now, judgeModel, judge: fake.judge });
  assert.equal(result.verdict, "win");
  assert.equal(result.judge_model, judgeModel);
  assert.equal(fake.calls.length, 1);
  assert.equal(fake.calls[0][0].gptAnswer, null);
});

test("a throwing judge resolves to an invalid judge_error", async () => {
  const fake = fakeJudge(null, new Error("JUDGE_UNPARSEABLE"));
  const result = await scoreQuestion({ question, site, gpt }, { now, judgeModel, judge: fake.judge });
  assert.equal(result.verdict, "invalid");
  assert.equal(result.reason, "judge_error: JUDGE_UNPARSEABLE");
  assert.equal(result.judge_model, judgeModel);
});
