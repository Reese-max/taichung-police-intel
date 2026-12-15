import test from "node:test";
import assert from "node:assert/strict";

const { leadTemplateAnswer } = await import(new URL("../../../workers/query-gateway/src/national-lead.js", import.meta.url));
const A = { id: 1, kind: "council_qa", event_date: "2025-03-01", proposer: "王小明", title: "監視器增設", outcome: "將持續檢討", authority: "警察局" };
const B = { id: 2, kind: "council_qa", event_date: "2026-05-10", proposer: "李大華議員", title: "路口監視器", outcome: "本局已編列預算增設路口監視器", authority: "警察局" };
const sentences = [{ text: "共找到 2 筆。", record_ids: [] }, { text: "警察局答復時間軸：x", record_ids: [1, 2] }];
const lead = (records, q) => leadTemplateAnswer(sentences, records, [], {}, q)[0];

test("latest police reply scopes to the councilor named in the question", () => {
  assert.deepEqual(lead([A, B], "王小明議員問監視器，警察局怎麼答？"), { text: "警察局最近一次答復在 2025-03-01，王小明議員問「監視器增設」時答「將持續檢討」。", record_ids: [1] });
});

test("no councilor named keeps newest overall", () => {
  assert.deepEqual(lead([A, B], "臺中市警察局對監視器的質詢怎麼答？").record_ids, [2]);
});

test("named councilor with only blank replies falls back to whole page", () => {
  assert.deepEqual(lead([{ ...A, outcome: "  " }, B], "王小明議員問監視器，警察局怎麼答？").record_ids, [2]);
});

test("multi-name proposer matches any listed councilor", () => {
  const C = { ...A, id: 3, proposer: "張美玲、陳志強議員", event_date: "2024-01-02" };
  assert.deepEqual(lead([C, B], "陳志強議員問監視器，警察局怎麼答？").record_ids, [3]);
});

test("newest record wins among the named councilor's replies", () => {
  const D = { ...A, id: 4, event_date: "2025-09-09", outcome: "已完成建置" };
  assert.deepEqual(lead([A, D, B], "王小明議員問監視器，警察局怎麼答？").record_ids, [4]);
});

test("a name absent from all proposers is ignored", () => {
  assert.deepEqual(lead([A, B], "張三議員問監視器，警察局怎麼答？").record_ids, [2]);
});
