import { test } from "node:test";
import assert from "node:assert/strict";
import { checkAnswerSentences } from "../../../eval/ask-vs-gpt/mechanical.mjs";
import { scoreQuestion } from "../../../eval/ask-vs-gpt/score.mjs";
import { askSite } from "../../../eval/ask-vs-gpt/run.mjs";

const R = { id: 7, jurisdiction: "高雄市", event_date: "2026-11-01", title: "詐騙防制專案", outcome: "警察局答復將加強宣導165專線", case_number: "A1", official_url: "https://example.gov.tw/a" };
const check = (text, ids = [7], records = [R]) => checkAnswerSentences({ kind: "llm", sentences: [{ text, record_ids: ids }] }, records);

test("only checks LLM answers with sentences", () => {
  for (const answer of [null, { kind: "template", sentences: [] }, { kind: "llm" }]) assert.equal(checkAnswerSentences(answer, [R]), null);
});

test("skips template sentences and accepts supported dates and quotes", () => {
  const answer = { kind: "llm", sentences: [
    { text: "共找到 30 筆符合條件的紀錄，本頁列出 1 筆。", record_ids: [7] },
    { text: "另有 999 筆未收錄。", record_ids: [] },
    { text: "高雄市於 2026-11-01 提到「加強宣導165專線」。[7]", record_ids: [7] },
    { text: "這些紀錄最近一次同步於 2026-12-10（資料截至日期）。", record_ids: [7] },
  ] };
  assert.deepEqual(checkAnswerSentences(answer, [R]), { uncited_sentences: 0, unsupported_tokens: 0 });
  answer.sentences[2].text = answer.sentences[2].text.replace("2026-11-01", "2026年11月1日");
  assert.deepEqual(checkAnswerSentences(answer, [R]), { uncited_sentences: 0, unsupported_tokens: 0 });
});

test("detects unknown citations and records beyond the first twelve", () => {
  assert.deepEqual(check("x", [99]), { uncited_sentences: 1, unsupported_tokens: 0 });
  assert.deepEqual(check("x", [13], Array.from({ length: 13 }, (_, i) => ({ id: i + 1 }))), { uncited_sentences: 1, unsupported_tokens: 0 });
});

test("detects unsupported dates, quotes and numbers", () => {
  for (const text of ["高雄市於 2026-10-05 提到詐騙。", "警察局說「加強宣導反詐騙」。", "共派出 5 名員警。"]) {
    assert.deepEqual(check(text), { uncited_sentences: 0, unsupported_tokens: 1 });
  }
});

test("normalizes full-width and ROC dates, counts each unsupported token", () => {
  assert.deepEqual(check("於 ２０２６年１１月１日與民國115年11月1日撥打１６５。"), { uncited_sentences: 0, unsupported_tokens: 0 });
  assert.deepEqual(check("２０２５-１-１、２０２５-１-１，共 5 與 5，網址 www.example.org。"), { uncited_sentences: 0, unsupported_tokens: 5 });
});

test("sentence failures bypass the judge; clean results reach it", async () => {
  let calls = 0;
  const judge = async () => { calls++; return { verdict: "win", reason: "完整" }; };
  const site = { ok: true, records: [R], answer: { as_of: null, sentences: [{ text: "x", record_ids: [7] }] }, answer_check: { uncited_sentences: 0, unsupported_tokens: 2 } };
  const options = { now: new Date("2026-12-07T04:00:00Z"), judgeModel: "gemini-2.5-pro", judge };
  const failed = await scoreQuestion({ question: "查詢", site }, options);
  assert.equal(failed.verdict, "loss");
  assert.equal(failed.reason, "fabricated_answer_sentence");
  assert.equal(failed.fabricated, true);
  assert.equal(failed.mechanical.unsupported_tokens, 2);
  assert.equal(failed.mechanical.fabricated, true);
  assert.equal(calls, 0);
  site.answer_check = { uncited_sentences: 0, unsupported_tokens: 0 };
  const passed = await scoreQuestion({ question: "查詢", site }, options);
  assert.equal(passed.verdict, "win");
  assert.equal(passed.mechanical.uncited_sentences, 0);
  assert.equal(calls, 1);
});

test("askSite checks the full response before trimming", async () => {
  const body = { parser: { kind: "llm" }, records: [R], answer: { kind: "llm", sentences: [{ text: "高雄市於 2026-10-05 提到詐騙。", record_ids: [7] }] } };
  const options = { gatewayUrl: "https://example.org", fetchImpl: async () => ({ ok: true, status: 200, json: async () => body }) };
  assert.deepEqual((await askSite("查詢", options)).answer_check, { uncited_sentences: 0, unsupported_tokens: 1 });
  body.answer.kind = "template";
  assert.equal((await askSite("查詢", options)).answer_check, null);
  body.answer.kind = "llm";
  body.records = [{ ...R, outcome: "字".repeat(40) + "完整引文" }];
  body.answer.sentences = Array.from({ length: 6 }, (_, i) => ({ text: i === 5 ? "「完整引文」" : "正常。", record_ids: [7] }));
  assert.deepEqual((await askSite("查詢", options)).answer_check, { uncited_sentences: 0, unsupported_tokens: 0 });
  body.answer.sentences[5].text = "數字 999";
  assert.equal((await askSite("查詢", options)).answer_check.unsupported_tokens, 1);
});
