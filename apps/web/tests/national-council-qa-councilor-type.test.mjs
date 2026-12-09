import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { councilQaCouncilorSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：詐騙", outcome: "a", event_date: "2026-08-31", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 2, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：詐騙", outcome: "b", event_date: "2026-09-30", case_number: "第4屆第8次定期會 市政總質詢" },
  { id: 3, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：詐騙", outcome: "c", event_date: "2026-09-29", case_number: "第4屆第8次定期會 市政總質詢" },
  { id: 4, kind: "council_qa", proposer: "吳佩芸", title: "吳佩芸議員問警察局：詐騙", outcome: "d", event_date: "2026-08-30", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 5, kind: "council_qa", proposer: "吳佩芸", title: "吳佩芸議員問警察局：詐騙", outcome: "e", event_date: "2026-08-06", case_number: "第4屆第8次定期會 業務質詢" },
];

test("councilQaCouncilorSentence counts only the asked meeting type", () => {
  const result = councilQaCouncilorSentence(records, { meetingType: "業務質詢" });
  assert.ok(result.text.startsWith("依本頁質詢問答，提問議員與質詢日期：（只計案號含「業務質詢」的 3 筆）吳佩芸 2 筆（2026-08-30、2026-08-06）、王大明 1 筆（2026-08-31）。"));
  assert.deepEqual(result.record_ids, [1, 4, 5]);
});

test("councilQaCouncilorSentence without a matching meeting type ranks all records", () => {
  const expected = "依本頁質詢問答，提問議員與質詢日期：王大明 3 筆（2026-09-30、2026-09-29、2026-08-31）、吳佩芸 2 筆（2026-08-30、2026-08-06）。";
  for (const options of [undefined, null, { meetingType: null }, { meetingType: "工作報告" }]) {
    const result = councilQaCouncilorSentence(records, options);
    assert.ok(result.text.startsWith(expected));
    assert.deepEqual(result.record_ids, [1, 2, 3, 4, 5]);
  }
});

test("councilQaCouncilorSentence returns null when nothing is eligible", () => {
  assert.equal(councilQaCouncilorSentence([], { meetingType: "業務質詢" }), null);
});

test("national-ask passes the question's meeting type to the councilor sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaCouncilorSentence(result.records, { meetingType: meetingTypeFromQuestion(question) })"));
});
