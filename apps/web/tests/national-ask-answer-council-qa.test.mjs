import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, COUNCIL_INTERPELLATION_KINDS, COUNCIL_QA_NOTE }
  from "../../../workers/query-gateway/src/national-answer.js";

const RECORDS = [
  { id: 1, kind: "bill", jurisdiction: "臺中市", title: "監視器設置", event_date: "2026-01-01", outcome: "通過" },
  { id: 2, kind: "council_qa", jurisdiction: "臺中市", title: "王明哲議員問警察局：監視器何時補齊", event_date: "2026-05-20", authority: "警察局吳局長敬田", outcome: "本局將於年底前完成，會後提供書面資料" },
  { id: 3, kind: "council_qa", jurisdiction: "臺中市", title: "李大華議員問警察局：詐騙案件增加", event_date: "2026-06-01", authority: null, outcome: "已成立專案小組" },
];

test("buildAskAnswer lists council_qa question/answer excerpts with dates", () => {
  const answer = buildAskAnswer(RECORDS, { total: 3, asks_interpellation: true, filters: {} });
  assert.ok(answer.sentences[0].text.includes("本頁有標示審議結果的 1 筆：通過 1 筆。"));
  assert.ok(answer.sentences[0].text.includes("本頁含 2 筆縣市議會質詢紀錄"));
  assert.deepEqual(answer.sentences.find(sentence => sentence.text.startsWith("質詢問答")), {
    text: "質詢問答（依日期由新到舊）："
      + "2026-06-01「李大華議員問警察局：詐騙案件增加」，警察局答「已成立專案小組」；"
      + "2026-05-20「王明哲議員問警察局：監視器何時補齊」，警察局吳局長敬田答「本局將於年底前完成，會後提供書面資料」。"
      + COUNCIL_QA_NOTE,
    record_ids: [3, 2],
  });
});

test("buildAskAnswer clips long council_qa titles at 60 chars and marks undated records", () => {
  const records = [{ id: 9, kind: "council_qa", jurisdiction: "臺中市", title: "甲".repeat(70), authority: "", outcome: "已改善" }];
  const answer = buildAskAnswer(records, { total: 1, asks_interpellation: true, filters: {} });
  const sentence = answer.sentences.at(-1);
  assert.ok(sentence.text.startsWith("質詢問答（依日期由新到舊）："));
  assert.ok(sentence.text.includes(`日期未標示「${"甲".repeat(60)}…」`));
  assert.deepEqual(sentence.record_ids, [9]);
});

test("buildAskAnswer pushes no council_qa sentence when there are no council_qa records", () => {
  const answer = buildAskAnswer([RECORDS[0]], { total: 1, asks_interpellation: true, filters: {} });
  assert.ok(answer.sentences.every(sentence => !sentence.text.startsWith("質詢問答")));
});

test("COUNCIL_INTERPELLATION_KINDS includes council_qa and is frozen", () => {
  assert.ok(COUNCIL_INTERPELLATION_KINDS.includes("council_qa"));
  assert.ok(Object.isFrozen(COUNCIL_INTERPELLATION_KINDS));
});
