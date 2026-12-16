import test from "node:test";
import assert from "node:assert/strict";

const { leadTemplateAnswer } = await import(new URL("../../../workers/query-gateway/src/national-lead.js", import.meta.url));
const A = { id: 1, kind: "council_qa", event_date: "2025-03-01", proposer: "王小明", title: "詐騙案件增加", outcome: "加強宣導", authority: "警察局" };
const B = { id: 2, kind: "council_qa", event_date: "2026-05-10", proposer: "李大華", title: "路口監視器", outcome: "監視器協助偵辦詐騙", authority: "警察局" };
const sentences = [{ text: "共找到 2 筆。", record_ids: [] }, { text: "警察局答復時間軸：x", record_ids: [1, 2] }];
const question = "臺中市警察局對詐騙的質詢怎麼答？";
const lead = (records, filters, q = question) => leadTemplateAnswer(sentences, records, [], filters, q)[0];

test("keyword in title beats a newer off-topic reply", () => {
  assert.deepEqual(lead([A, B], { q: "詐騙" }), { text: "警察局最近一次答復在 2025-03-01，王小明議員問「詐騙案件增加」時答「加強宣導」。", record_ids: [1] });
});

test("no keyword keeps newest overall", () => {
  assert.deepEqual(lead([A, B], {}).record_ids, [2]);
});

test("keyword matching no title falls back to newest", () => {
  assert.deepEqual(lead([A, B], { q: "毒品" }).record_ids, [2]);
});

test("every whitespace term must appear in the title", () => {
  const C = { ...A, id: 3, event_date: "2024-01-01", title: "詐騙與監視器" };
  assert.deepEqual(lead([A, B, C], { q: "詐騙 監視器" }).record_ids, [3]);
});

test("keyword longer than 10 characters is ignored", () => {
  assert.deepEqual(lead([A, B], { q: "詐騙集團車手提款熱點分析報告" }).record_ids, [2]);
});

test("councilor scoping still applies before keyword narrowing", () => {
  assert.deepEqual(lead([A, B], { q: "詐騙" }, "李大華議員問詐騙，警察局怎麼答？").record_ids, [2]);
});
