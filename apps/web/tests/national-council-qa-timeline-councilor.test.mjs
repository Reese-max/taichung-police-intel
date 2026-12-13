import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { councilQaAnswerTimelineSentence, TIMELINE_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "王明哲", outcome: "甲答", event_date: "2026-03-01", case_number: "第4屆第7次定期會 業務質詢" },
  { id: 2, kind: "council_qa", proposer: "李大華", outcome: "乙答", event_date: "2026-04-01", case_number: "第4屆第7次定期會 業務質詢" },
  { id: 3, kind: "council_qa", proposer: "王明哲", outcome: "丙答", event_date: "2026-05-01", case_number: "第4屆第8次定期會 市政總質詢" },
  { id: 4, kind: "council_qa", proposer: "王明哲", outcome: "丁答", event_date: "2026-06-01", case_number: "第4屆第8次定期會 業務質詢" },
];

test("timeline sentence scopes the pool to the named councilor", () => {
  const result = councilQaAnswerTimelineSentence(records, { councilor: "王明哲" });
  assert.equal(result.text,
    "警察局答復時間軸（依日期由舊到新，只計王明哲議員的 3 筆）："
    + "2026-03-01 王明哲議員問，警察局答「甲答」；"
    + "2026-05-01 王明哲議員問，警察局答「丙答」；"
    + "2026-06-01 王明哲議員問，警察局答「丁答」。"
    + TIMELINE_NOTE);
  assert.deepEqual(result.record_ids, [1, 3, 4]);
});

test("timeline sentence combines councilor and meeting type scoping", () => {
  const result = councilQaAnswerTimelineSentence(records, { councilor: "王明哲", meetingType: "業務質詢" });
  assert.equal(result.text,
    "警察局答復時間軸（依日期由舊到新，只計王明哲議員、案號含「業務質詢」的 2 筆）："
    + "2026-03-01 王明哲議員問，警察局答「甲答」；"
    + "2026-06-01 王明哲議員問，警察局答「丁答」。"
    + TIMELINE_NOTE);
  assert.deepEqual(result.record_ids, [1, 4]);
});

test("typed subset under two days keeps the councilor pool", () => {
  const result = councilQaAnswerTimelineSentence(records, { councilor: "王明哲", meetingType: "市政總質詢" });
  assert.equal(result.text,
    "警察局答復時間軸（依日期由舊到新，只計王明哲議員的 3 筆）："
    + "2026-03-01 王明哲議員問，警察局答「甲答」；"
    + "2026-05-01 王明哲議員問，警察局答「丙答」；"
    + "2026-06-01 王明哲議員問，警察局答「丁答」。"
    + TIMELINE_NOTE);
  assert.deepEqual(result.record_ids, [1, 3, 4]);
});

test("timeline sentence stays unscoped without a usable councilor", () => {
  for (const options of [undefined, {}, { councilor: "" }, { councilor: null }, { councilor: "陳一二" }, { councilor: "李大華" }]) {
    const result = councilQaAnswerTimelineSentence(records, options);
    assert.ok(result.text.startsWith("警察局答復時間軸（依日期由舊到新，共 4 筆）："));
    assert.deepEqual(result.record_ids, [1, 2, 3, 4]);
  }
});

test("ask handler passes the asked councilor to the timeline sentence", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaAnswerTimelineSentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
