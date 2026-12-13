import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { councilQaTermAnswerSentence, TERM_ANSWER_PREFIX, TERM_ANSWER_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", case_number: "第3屆第6次定期會 業務質詢", proposer: "吳佩芸", authority: "警察局長", outcome: "酒駕取締將持續執行。", event_date: "2021-10-05" },
  { id: 2, kind: "council_qa", case_number: "第3屆第8次定期會 市政總質詢", outcome: "今年取締酒駕 3,200 件。", event_date: "2022-05-10" },
  { id: 3, kind: "council_qa", case_number: "第4屆第2次定期會 業務質詢", proposer: "李大華", outcome: "已擴大酒駕臨檢勤務。", event_date: "2023-11-01" },
  { id: 4, kind: "council_qa", case_number: "第4屆第3次定期會 市政總質詢", outcome: "酒駕案件下降。", event_date: "2024-03-01" },
];

test("councilQaTermAnswerSentence narrows to the asked meeting type across two terms", () => {
  assert.deepEqual(councilQaTermAnswerSentence(records, { meetingType: "業務質詢" }), {
    text: TERM_ANSWER_PREFIX + "（只計案號含「業務質詢」的 2 筆）第3屆 1 筆，最新一筆 2021-10-05 吳佩芸議員問，警察局長答「酒駕取締將持續執行。」；第4屆 1 筆，最新一筆 2023-11-01 李大華議員問，警察局答「已擴大酒駕臨檢勤務。」。" + TERM_ANSWER_NOTE,
    record_ids: [1, 3],
  });
});

test("councilQaTermAnswerSentence keeps every meeting type when no type is in effect", () => {
  const expected = {
    text: TERM_ANSWER_PREFIX + "第3屆 2 筆，最新一筆 2022-05-10 警察局答「今年取締酒駕 3,200 件。」；第4屆 2 筆，最新一筆 2024-03-01 警察局答「酒駕案件下降。」。" + TERM_ANSWER_NOTE,
    record_ids: [2, 4],
  };
  for (const options of [undefined, null, { meetingType: null }, { meetingType: "工作報告" }]) {
    assert.deepEqual(councilQaTermAnswerSentence(records, options), expected);
  }
});

test("councilQaTermAnswerSentence falls back when the typed records cover only one term", () => {
  assert.deepEqual(councilQaTermAnswerSentence([records[0], records[1], records[3]], { meetingType: "業務質詢" }), {
    text: TERM_ANSWER_PREFIX + "第3屆 2 筆，最新一筆 2022-05-10 警察局答「今年取締酒駕 3,200 件。」；第4屆 1 筆，最新一筆 2024-03-01 警察局答「酒駕案件下降。」。" + TERM_ANSWER_NOTE,
    record_ids: [2, 4],
  });
});

test("councilQaTermAnswerSentence returns null for empty records with a meeting type", () => {
  assert.equal(councilQaTermAnswerSentence([], { meetingType: "業務質詢" }), null);
});

test("national-ask passes the meeting type to the term answer sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaTermAnswerSentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
