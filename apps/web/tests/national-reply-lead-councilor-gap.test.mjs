import test from "node:test";
import assert from "node:assert/strict";

const { leadTemplateAnswer } = await import(new URL("../../../workers/query-gateway/src/national-lead.js", import.meta.url));
const A = { id: 1, kind: "council_qa", event_date: "2025-03-01", proposer: "王小明", title: "監視器增設", outcome: "  ", authority: "警察局" };
const B = { id: 2, kind: "council_qa", event_date: "2026-05-10", proposer: "李大華議員", title: "路口監視器", outcome: "本局已編列預算增設路口監視器", authority: "警察局" };
const sentences = [{ text: "共找到 2 筆。", record_ids: [] }, { text: "警察局答復時間軸：x", record_ids: [1, 2] }];

test("named councilor with no police reply gets a note before the quoted reply", () => {
  const result = leadTemplateAnswer(sentences, [A, B], [], {}, "王小明議員問監視器，警察局怎麼答？");
  assert.deepEqual(result[0].record_ids, [2]);
  assert.deepEqual(result[1], { text: "王小明議員在本頁的 1 筆質詢問答都沒有警察局答復摘錄，以上答復來自其他議員的質詢。", record_ids: [1] });
  assert.equal(result[2].text, "警察局答復時間軸：x");
});

test("note counts all of the named councilor's questions in page order", () => {
  const C = { ...A, id: 3, proposer: "張美玲、王小明議員", event_date: "2024-01-02" };
  const result = leadTemplateAnswer(sentences, [A, C, B], [], {}, "王小明議員問監視器，警察局怎麼答？");
  assert.ok(result[1].text.startsWith("王小明議員在本頁的 2 筆"));
  assert.deepEqual(result[1].record_ids, [1, 3]);
});

test("no note when the named councilor has a police reply", () => {
  const result = leadTemplateAnswer(sentences, [{ ...A, outcome: "將持續檢討" }, B], [], {}, "王小明議員問監視器，警察局怎麼答？");
  assert.ok(!result.some(sentence => sentence.text?.includes("都沒有警察局答復摘錄")));
});

test("no note when the named councilor is not a proposer on the page", () => {
  const result = leadTemplateAnswer(sentences, [A, B], [], {}, "張三議員問監視器，警察局怎麼答？");
  assert.ok(!result.some(sentence => sentence.text?.includes("都沒有警察局答復摘錄")));
});

test("no note for questions that do not ask how police answered", () => {
  const result = leadTemplateAnswer(sentences, [A, B], [], {}, "王小明議員問過哪些監視器質詢？");
  assert.ok(!result.some(sentence => sentence.text?.includes("都沒有警察局答復摘錄")));
});
