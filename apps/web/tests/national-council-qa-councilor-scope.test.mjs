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

test("councilQaCouncilorSentence scopes to the named councilor", () => {
  const result = councilQaCouncilorSentence(records, { councilor: "吳佩芸" });
  assert.ok(result.text.startsWith("依本頁質詢問答，提問議員與質詢日期：（只計吳佩芸議員的 2 筆）吳佩芸 2 筆（2026-08-30、2026-08-06）。"));
  assert.deepEqual(result.record_ids, [4, 5]);
});

test("councilQaCouncilorSentence scopes to councilor and meeting type together", () => {
  const result = councilQaCouncilorSentence(records, { councilor: "王大明", meetingType: "市政總質詢" });
  assert.ok(result.text.startsWith("依本頁質詢問答，提問議員與質詢日期：（只計王大明議員、案號含「市政總質詢」的 2 筆）王大明 2 筆（2026-09-30、2026-09-29）。"));
  assert.deepEqual(result.record_ids, [2, 3]);
});

test("councilQaCouncilorSentence keeps councilor scope when meeting type matches nothing", () => {
  const result = councilQaCouncilorSentence(records, { councilor: "王大明", meetingType: "工作報告" });
  assert.ok(result.text.startsWith("依本頁質詢問答，提問議員與質詢日期：（只計王大明議員的 3 筆）王大明 3 筆（2026-09-30、2026-09-29、2026-08-31）。"));
  assert.deepEqual(result.record_ids, [1, 2, 3]);
});

test("councilQaCouncilorSentence ignores an unmatched or empty councilor", () => {
  const expected = "依本頁質詢問答，提問議員與質詢日期：王大明 3 筆（2026-09-30、2026-09-29、2026-08-31）、吳佩芸 2 筆（2026-08-30、2026-08-06）。";
  for (const options of [{ councilor: "林小華" }, { councilor: "" }, { councilor: "  " }, { councilor: null }]) {
    const result = councilQaCouncilorSentence(records, options);
    assert.ok(result.text.startsWith(expected));
    assert.deepEqual(result.record_ids, [1, 2, 3, 4, 5]);
  }
});

test("national-ask passes the question's councilor to the councilor sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaCouncilorSentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
