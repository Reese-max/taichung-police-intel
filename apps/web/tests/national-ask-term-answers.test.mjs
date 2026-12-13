import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { TERM_ANSWER_PREFIX, TERM_ANSWER_NOTE, councilQaTermAnswerSentence, councilQaIntentPrefix, promoteCouncilQaIntentSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", case_number: "第3屆第6次定期會 業務質詢", proposer: "吳佩芸", authority: "警察局長", outcome: "酒駕取締將持續執行。", event_date: "2021-10-05" },
  { id: 2, kind: "council_qa", case_number: "第3屆第8次定期會 業務質詢", outcome: "今年取締酒駕 3,200 件。", event_date: "2022-05-10" },
  { id: 3, kind: "council_qa", case_number: "第4屆第2次定期會 業務質詢", proposer: "李大華", outcome: "已擴大酒駕臨檢勤務。", event_date: "2023-11-01T00:00:00" },
  { id: 4, kind: "bill", case_number: "第4屆第2次定期會", outcome: "x", event_date: "2023-11-02" },
  { id: 5, kind: "council_qa", case_number: "警察局工作報告及說明", outcome: "y", event_date: "2026-09-03" },
  { id: 6, kind: "council_qa", case_number: "第4屆第3次定期會", outcome: "  ", event_date: "2024-01-01" },
];

test("councilQaTermAnswerSentence lists the latest police answer per council term", () => {
  assert.deepEqual(councilQaTermAnswerSentence(records), {
    text: "各屆警察局答復比較（依屆別由舊到新）：第3屆 2 筆，最新一筆 2022-05-10 警察局答「今年取締酒駕 3,200 件。」；第4屆 1 筆，最新一筆 2023-11-01 李大華議員問，警察局答「已擴大酒駕臨檢勤務。」。" + TERM_ANSWER_NOTE,
    record_ids: [2, 3],
  });
});

test("councilQaTermAnswerSentence says there is nothing to compare when only one term is covered", () => {
  assert.deepEqual(councilQaTermAnswerSentence([
    { id: 7, kind: "council_qa", case_number: "第4屆第1次定期會", outcome: "好", event_date: null },
  ]), {
    text: "各屆警察局答復比較（依屆別由舊到新）：第4屆 1 筆，最新一筆 日期未標示 警察局答「好」。本頁質詢問答只涵蓋第4屆，查不到其他屆的答復可比較。" + TERM_ANSWER_NOTE,
    record_ids: [7],
  });
});

test("councilQaTermAnswerSentence returns null when there is nothing to show", () => {
  assert.equal(councilQaTermAnswerSentence(null), null);
  assert.equal(councilQaTermAnswerSentence([]), null);
  assert.equal(councilQaTermAnswerSentence(records.slice(3)), null);
});

test("councilQaIntentPrefix maps term-change questions to the term answer sentence", () => {
  assert.equal(
    councilQaIntentPrefix("臺中市警察局對酒駕取締的質詢，這兩屆的答復有什麼變化？"),
    TERM_ANSWER_PREFIX);
  assert.equal(
    councilQaIntentPrefix("臺中市警察局歷屆對警察宿舍怎麼答？"),
    TERM_ANSWER_PREFIX);
  assert.equal(
    councilQaIntentPrefix("臺中市警察局對「增設路口監視器」的質詢，過去怎麼答？前後說法一致嗎？"),
    "警察局答復時間軸");
  assert.equal(
    councilQaIntentPrefix("臺中市議會第 4 屆以來，哪些議員最常在業務質詢問到詐騙？"),
    "依本頁質詢問答，提問議員與質詢日期：");
});

test("promoteCouncilQaIntentSentence promotes the term answer sentence for term-change questions", () => {
  const promoted = promoteCouncilQaIntentSentence([
    { text: "共找到 3 筆", record_ids: [] },
    { text: "其他", record_ids: [] },
    { text: TERM_ANSWER_PREFIX + "第4屆 1 筆", record_ids: [1] },
  ], "這兩屆的答復有什麼變化？");
  assert.ok(promoted[1].text.startsWith(TERM_ANSWER_PREFIX));
});

test("national-ask appends the term answer sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaTermAnswerSentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
