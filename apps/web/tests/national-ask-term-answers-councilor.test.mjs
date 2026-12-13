import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { councilQaTermAnswerSentence, TERM_ANSWER_PREFIX, TERM_ANSWER_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", case_number: "第3屆第6次定期會 業務質詢", proposer: "王明哲", outcome: "酒駕取締將持續執行。", event_date: "2021-10-05" },
  { id: 2, kind: "council_qa", case_number: "第3屆第8次定期會 市政總質詢", proposer: "李大華", outcome: "今年取締酒駕 3,200 件。", event_date: "2022-05-10" },
  { id: 3, kind: "council_qa", case_number: "第4屆第2次定期會 業務質詢", proposer: "王明哲", outcome: "已擴大酒駕臨檢勤務。", event_date: "2023-11-01" },
  { id: 4, kind: "council_qa", case_number: "第4屆第3次定期會 市政總質詢", proposer: "李大華", outcome: "酒駕案件下降。", event_date: "2024-03-01" },
  { id: 5, kind: "council_qa", case_number: "第4屆第3次定期會 市政總質詢", proposer: "王明哲", outcome: "會加強路檢。", event_date: "2024-03-02" },
];

test("councilQaTermAnswerSentence scopes per-term answers to the asked councilor", () => {
  const expected = {
    text: TERM_ANSWER_PREFIX + "（只計王明哲議員的 3 筆）第3屆 1 筆，最新一筆 2021-10-05 王明哲議員問，警察局答「酒駕取締將持續執行。」；第4屆 2 筆，最新一筆 2024-03-02 王明哲議員問，警察局答「會加強路檢。」。" + TERM_ANSWER_NOTE,
    record_ids: [1, 5],
  };
  assert.deepEqual(councilQaTermAnswerSentence(records, { councilor: "王明哲" }), expected);
  assert.deepEqual(councilQaTermAnswerSentence(records, { councilor: "王明哲", meetingType: "市政總質詢" }), expected);
});

test("councilQaTermAnswerSentence combines the councilor scope with the meeting type", () => {
  assert.deepEqual(councilQaTermAnswerSentence(records, { councilor: "王明哲", meetingType: "業務質詢" }), {
    text: TERM_ANSWER_PREFIX + "（只計王明哲議員、案號含「業務質詢」的 2 筆）第3屆 1 筆，最新一筆 2021-10-05 王明哲議員問，警察局答「酒駕取締將持續執行。」；第4屆 1 筆，最新一筆 2023-11-01 王明哲議員問，警察局答「已擴大酒駕臨檢勤務。」。" + TERM_ANSWER_NOTE,
    record_ids: [1, 3],
  });
});

test("councilQaTermAnswerSentence keeps every record when the councilor is absent or unknown", () => {
  const expected = {
    text: TERM_ANSWER_PREFIX + "第3屆 2 筆，最新一筆 2022-05-10 李大華議員問，警察局答「今年取締酒駕 3,200 件。」；第4屆 3 筆，最新一筆 2024-03-02 王明哲議員問，警察局答「會加強路檢。」。" + TERM_ANSWER_NOTE,
    record_ids: [2, 5],
  };
  for (const options of [{ councilor: "陳小明" }, { councilor: "  " }, { councilor: null }, undefined]) {
    assert.deepEqual(councilQaTermAnswerSentence(records, options), expected);
  }
});

test("councilQaTermAnswerSentence names the councilor in the single-term trailing sentence", () => {
  assert.deepEqual(councilQaTermAnswerSentence([records[0], records[2], records[3]], { councilor: "李大華" }), {
    text: TERM_ANSWER_PREFIX + "（只計李大華議員的 1 筆）第4屆 1 筆，最新一筆 2024-03-01 李大華議員問，警察局答「酒駕案件下降。」。本頁李大華議員的質詢問答只涵蓋第4屆，查不到其他屆的答復可比較。" + TERM_ANSWER_NOTE,
    record_ids: [4],
  });
});

test("national-ask passes the councilor to the term answer sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaTermAnswerSentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
