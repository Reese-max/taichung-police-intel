import assert from "node:assert/strict";
import test from "node:test";
import { unknownAnswerIds } from "../../../eval/ask-vs-gpt/mechanical.mjs";
import { scoreQuestion } from "../../../eval/ask-vs-gpt/score.mjs";

const now = new Date("2026-12-07T04:00:00Z");
const judgeModel = "gemini-2.5-pro";
const question = "高雄市議會最近對詐騙有什麼提案？";
const goodRecord = { id: 7, jurisdiction: "高雄市", case_number: "A1", event_date: "2026-11-01", title: "詐騙防制", official_url: "https://example.gov.tw/a" };
const gpt = { ok: true, answer: "g" };

function fakeJudge(result, error) {
  const calls = [];
  const judge = (...args) => { calls.push(args); if (error) throw error; return result; };
  return { judge, calls };
}

test("unknownAnswerIds returns sorted unique ids missing from records", () => {
  const answer = { sentences: [{ text: "a", record_ids: [1, 9, 9, 3] }, { text: "b", record_ids: [5, "x", 1.5] }] };
  assert.deepEqual(unknownAnswerIds(answer, [{ id: 1 }, { id: 3 }]), [5, 9]);
});

test("unknownAnswerIds returns [] for malformed answers", () => {
  assert.deepEqual(unknownAnswerIds(null, [{ id: 1 }]), []);
  assert.deepEqual(unknownAnswerIds({ sentences: "x" }, []), []);
  assert.deepEqual(unknownAnswerIds({ sentences: [null, { text: "c" }] }, []), []);
});

test("unknownAnswerIds caps the result at 20 ids", () => {
  const sentences = [];
  for (let i = 100; i <= 124; i += 1) sentences.push({ text: "s", record_ids: [i] });
  const result = unknownAnswerIds({ sentences }, []);
  assert.equal(result.length, 20);
  assert.equal(result[0], 100);
});

test("answer sentence ids missing from records lose as fabricated without judging", async () => {
  const fake = fakeJudge({ verdict: "win", reason: "完整" });
  const site = { ok: true, total: 1, total_capped: false, records: [goodRecord], answer: { as_of: null, sentences: [{ text: "x", record_ids: [7, 99] }] } };
  const result = await scoreQuestion({ question, site, gpt }, { now, judgeModel, judge: fake.judge });
  assert.equal(result.verdict, "loss");
  assert.equal(result.reason, "fabricated_answer_citation");
  assert.equal(result.fabricated, true);
  assert.deepEqual(result.mechanical.unknown_answer_ids, [99]);
  assert.equal(result.mechanical.fabricated, true);
  assert.equal(result.judge_model, null);
  assert.equal(fake.calls.length, 0);
});

test("answer sentence ids present in records are judged normally", async () => {
  const fake = fakeJudge({ verdict: "win", reason: "完整" });
  const site = { ok: true, total: 1, total_capped: false, records: [goodRecord], answer: { as_of: null, sentences: [{ text: "x", record_ids: [7] }] } };
  const result = await scoreQuestion({ question, site, gpt }, { now, judgeModel, judge: fake.judge });
  assert.equal(result.verdict, "win");
  assert.equal(fake.calls.length, 1);
  assert.equal("unknown_answer_ids" in result.mechanical, false);
});
