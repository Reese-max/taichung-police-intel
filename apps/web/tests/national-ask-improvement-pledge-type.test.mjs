import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { IMPROVEMENT_PLEDGE_PREFIX, IMPROVEMENT_PLEDGE_NOTE, councilQaImprovementPledgeSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "陳雅倫", outcome: "會加強巡邏", event_date: "2026-09-03", case_number: "警察局工作報告及說明" },
  { id: 2, kind: "council_qa", proposer: "李大華", outcome: "將改善號誌", event_date: "2026-10-05", case_number: "市政總質詢" },
  { id: 3, kind: "council_qa", outcome: "會強化宣導", event_date: "2026-08-01", case_number: "警察局工作報告及說明" },
];

test("councilQaImprovementPledgeSentence limits the count to the asked meeting type", () => {
  assert.deepEqual(councilQaImprovementPledgeSentence(records, { meetingType: "工作報告" }), {
    text: IMPROVEMENT_PLEDGE_PREFIX + "的質詢問答 2 筆（只計案號含「工作報告」的紀錄，依日期由新到舊列前 2 筆，未標示日期者排在後面）：2026-09-03 陳雅倫議員問，警察局答「會加強巡邏」（承諾用語：會加強）；2026-08-01 警察局答「會強化宣導」（承諾用語：會強化）。" + IMPROVEMENT_PLEDGE_NOTE,
    record_ids: [1, 3],
  });
});

test("councilQaImprovementPledgeSentence keeps every record when the meeting type does not match or is missing", () => {
  for (const options of [{ meetingType: "業務質詢" }, undefined, null, { meetingType: null }]) {
    const result = councilQaImprovementPledgeSentence(records, options);
    assert.ok(result.text.startsWith(IMPROVEMENT_PLEDGE_PREFIX + "的質詢問答 3 筆（依日期由新到舊"));
    assert.deepEqual(result.record_ids, [2, 1, 3]);
  }
});

test("national-ask scopes the improvement pledge sentence by the asked meeting type", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaImprovementPledgeSentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
