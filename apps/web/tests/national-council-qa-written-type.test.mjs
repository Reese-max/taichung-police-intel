import assert from "node:assert/strict";
import test from "node:test";

import { councilQaCouncilorSentence, meetingTypeFromQuestion } from "../../../workers/query-gateway/src/national-forecast.js";

test("meetingTypeFromQuestion detects 書面質詢", () => {
  assert.equal(
    meetingTypeFromQuestion("新北市議會有哪些議員以書面質詢問過警察人力？"),
    "書面質詢");
  assert.equal(
    meetingTypeFromQuestion("臺北市議會今年哪些警政書面 質詢還查不到答復？"),
    "書面質詢");
});

test("meetingTypeFromQuestion keeps existing meeting types and nulls", () => {
  assert.equal(meetingTypeFromQuestion("最近一次業務質詢"), "業務質詢");
  assert.equal(meetingTypeFromQuestion("最近一次市政總質詢問了什麼"), "總質詢");
  assert.equal(meetingTypeFromQuestion("最近一次質詢是什麼時候"), null);
  assert.equal(meetingTypeFromQuestion(undefined), null);
});

test("councilor sentence counts only written-interpellation case numbers", () => {
  const records = [
    { id: 1, kind: "council_qa", proposer: "李小明", title: "李小明議員問警察局：警力不足", outcome: "a", event_date: "2026-10-01", case_number: "議員個人書面質詢及答復" },
    { id: 2, kind: "council_qa", proposer: "陳大華", title: "陳大華議員問警察局：警力不足", outcome: "b", event_date: "2026-09-15", case_number: "第4屆第8次定期會 業務質詢" },
    { id: 3, kind: "council_qa", proposer: "陳大華", title: "陳大華議員問警察局：警力調度", outcome: "c", event_date: "2026-08-20", case_number: "書面質詢 第14屆第4次定期大會" },
  ];
  const meetingType = meetingTypeFromQuestion("新北市議會有哪些議員以書面質詢問過警察人力？");
  const result = councilQaCouncilorSentence(records, { meetingType });
  assert.ok(result.text.startsWith(
    "依本頁質詢問答，提問議員與質詢日期：（只計案號含「書面質詢」的 2 筆）李小明 1 筆（2026-10-01）、陳大華 1 筆（2026-08-20）。"));
  assert.deepEqual(result.record_ids, [1, 3]);
});
