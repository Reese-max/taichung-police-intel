import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const { earlierFiguresSentence, applyEarlierFigures } = await import(new URL("../../../workers/query-gateway/src/national-figures-lead.js", import.meta.url));
const { leadTemplateAnswer } = await import(new URL("../../../workers/query-gateway/src/national-lead.js", import.meta.url));

const F1 = { id: 21, kind: "council_qa", event_date: "2025-03-01", title: "監視器", outcome: "本局將評估增設" };
const F2 = { id: 22, kind: "council_qa", event_date: "2024-08-15", title: "監視器", outcome: "本局預計115年底前增設30支監視器", authority: "臺中市政府警察局" };
const F3 = { id: 23, kind: "council_qa", event_date: "2023-01-10", title: "監視器", outcome: "已完成120處路口" };
const F4 = { id: 24, kind: "council_qa", event_date: "2026-01-01", title: "監視器", outcome: "持續檢討" };
const F5 = { id: 25, kind: "council_qa", title: "監視器", outcome: "增設50支" };
const F6 = { id: 26, kind: "council_qa", event_date: "2022-05-05", title: "監視器", outcome: "本局預計115年底前增設30支監視器" };
const F7 = { id: 27, kind: "council_qa", event_date: "2021-01-01", title: "監視器", outcome: "112年完成50處" };
const F8 = { id: 28, kind: "council_qa", event_date: "2020-01-01", title: "監視器", outcome: "增設10支" };
const RECORDS = [F1, F2, F3, F4, F5, F6, F7, F8];

const Q = "臺中市警察局對監視器的質詢答復有提到具體數字或時程嗎？";
const EXPECTED = {
  text: "其他提到數字或時程的答復：2023-01-10 答「已完成120處路口」，提到「120處」；2021-01-01 答「112年完成50處」，提到「112年」「50處」。",
  record_ids: [23, 27],
};

test("earlier figure replies list up to two older dated replies with distinct outcomes", () => {
  assert.deepEqual(earlierFiguresSentence(RECORDS, Q), EXPECTED);
});

test("returns null when only the lead has figures, for non-figure questions, or non-array records", () => {
  assert.equal(earlierFiguresSentence([F1, F2, F4], Q), null);
  assert.equal(earlierFiguresSentence(RECORDS, "臺中市警察局對監視器的質詢怎麼答？"), null);
  assert.equal(earlierFiguresSentence("records", Q), null);
});

test("quotes are shortened by code point and full text kept in source_text", () => {
  const long = { ...F3, outcome: "120處" + "答".repeat(146) };
  const extra = earlierFiguresSentence([F1, F2, long, F4], Q);
  assert.ok(extra.text.includes(`「120處${"答".repeat(35)}…」`));
  assert.ok(extra.source_text.includes(`「120處${"答".repeat(115)}…」`));
});

test("applyEarlierFigures inserts the sentence right after the figures lead", () => {
  const sentences = [{ text: "共找到 8 筆。", record_ids: [] }, { text: "答復摘錄中提到的數字與時程：x", record_ids: [22, 23] }];
  const answer = applyEarlierFigures(leadTemplateAnswer(sentences, RECORDS, [], {}, Q), RECORDS, Q);
  assert.ok(answer[0].text.includes("最近一次提到數字或時程的答復在 "));
  assert.deepEqual(answer[0].record_ids, [22]);
  assert.deepEqual(answer[1], EXPECTED);
});

test("applyEarlierFigures returns the same reference for non-figure questions or non-array input", () => {
  const sentences = [{ text: "共找到 8 筆。", record_ids: [] }];
  assert.equal(applyEarlierFigures(sentences, RECORDS, "臺中市警察局對監視器的質詢怎麼答？"), sentences);
  assert.equal(applyEarlierFigures("sentences", RECORDS, Q), "sentences");
});

test("national-ask.js applies earlier figures after earlier replies", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("applyEarlierFigures(answer.sentences, result.records, question)"));
});
