import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer } from "../../../workers/query-gateway/src/national-answer.js";

test("buildAskAnswer keeps council_qa police reply up to 120 chars", () => {
  const records = [
    { id: 1, kind: "council_qa", jurisdiction: "臺中市", title: "王議員問警察局：監視器", event_date: "2026-05-20", authority: "警察局", outcome: "答".repeat(100) },
  ];
  const answer = buildAskAnswer(records, { total: 1, asks_interpellation: true, filters: {} });
  const sentence = answer.sentences.find(item => item.text.startsWith("質詢問答"));
  assert.ok(sentence);
  assert.ok(sentence.text.includes(`答「${"答".repeat(100)}」`));
});

test("buildAskAnswer clips council_qa police reply at 120 chars", () => {
  const records = [
    { id: 1, kind: "council_qa", jurisdiction: "臺中市", title: "王議員問警察局：監視器", event_date: "2026-05-20", authority: "警察局", outcome: "答".repeat(130) },
  ];
  const answer = buildAskAnswer(records, { total: 1, asks_interpellation: true, filters: {} });
  const sentence = answer.sentences.find(item => item.text.startsWith("質詢問答"));
  assert.ok(sentence);
  assert.ok(sentence.text.includes(`${"答".repeat(120)}…」`));
  assert.ok(!sentence.text.includes("答".repeat(121)));
});

test("buildAskAnswer still clips council_qa titles at 60 chars", () => {
  const records = [
    { id: 1, kind: "council_qa", jurisdiction: "臺中市", title: "甲".repeat(70), event_date: "2026-05-20", authority: "警察局", outcome: "已改善" },
  ];
  const answer = buildAskAnswer(records, { total: 1, asks_interpellation: true, filters: {} });
  const sentence = answer.sentences.find(item => item.text.startsWith("質詢問答"));
  assert.ok(sentence);
  assert.ok(sentence.text.includes(`「${"甲".repeat(60)}…」`));
});

test("buildAskAnswer keeps full 100-char reply in follow-up pledge sentence", () => {
  const outcome = "本局會後提供書面資料" + "答".repeat(90);
  const records = [
    { id: 1, kind: "council_qa", jurisdiction: "臺中市", title: "王議員問警察局：監視器", event_date: "2026-05-20", authority: "警察局", outcome },
  ];
  const answer = buildAskAnswer(records, { total: 1, asks_interpellation: true, filters: {} });
  const sentence = answer.sentences.find(item => item.text.startsWith("答復中含會後追蹤承諾"));
  assert.ok(sentence);
  assert.ok(sentence.text.includes(`答「${outcome}」`));
});
