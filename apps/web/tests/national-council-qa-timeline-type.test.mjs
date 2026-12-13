import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { councilQaAnswerTimelineSentence, TIMELINE_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "王大明", outcome: "甲答", event_date: "2026-08-06", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 2, kind: "council_qa", proposer: "王大明", outcome: "乙答", event_date: "2026-09-29", case_number: "第4屆第8次定期會 市政總質詢" },
  { id: 3, kind: "council_qa", proposer: "王大明", outcome: "丙答", event_date: "2026-08-30", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 4, kind: "council_qa", proposer: "王大明", outcome: "丁答", event_date: "2026-09-30", case_number: "第4屆第8次定期會 市政總質詢" },
];

test("timeline sentence limits the pool to case_number containing the meeting type", () => {
  const result = councilQaAnswerTimelineSentence(records, { meetingType: "業務質詢" });
  assert.equal(result.text,
    "警察局答復時間軸（依日期由舊到新，只計案號含「業務質詢」的 2 筆）："
    + "2026-08-06 王大明議員問，警察局答「甲答」；"
    + "2026-08-30 王大明議員問，警察局答「丙答」。"
    + TIMELINE_NOTE);
  assert.deepEqual(result.record_ids, [1, 3]);
});

test("timeline sentence stays unscoped without a usable meeting type", () => {
  const expected =
    "警察局答復時間軸（依日期由舊到新，共 4 筆）："
    + "2026-08-06 王大明議員問，警察局答「甲答」；"
    + "2026-08-30 王大明議員問，警察局答「丙答」；"
    + "2026-09-29 王大明議員問，警察局答「乙答」；"
    + "2026-09-30 王大明議員問，警察局答「丁答」。"
    + TIMELINE_NOTE;
  for (const options of [undefined, null, { meetingType: null }, { meetingType: "工作報告" }]) {
    const result = councilQaAnswerTimelineSentence(records, options);
    assert.equal(result.text, expected);
    assert.deepEqual(result.record_ids, [1, 3, 2, 4]);
  }
});

test("typed pool covering fewer than two days falls back to the full pool", () => {
  const partial = [records[0], records[1], records[3]];
  const result = councilQaAnswerTimelineSentence(partial, { meetingType: "業務質詢" });
  assert.ok(result.text.startsWith("警察局答復時間軸（依日期由舊到新，共 3 筆）："));
  assert.deepEqual(result.record_ids, [1, 2, 4]);
});

test("ask handler passes the asked meeting type to the timeline sentence", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaAnswerTimelineSentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
