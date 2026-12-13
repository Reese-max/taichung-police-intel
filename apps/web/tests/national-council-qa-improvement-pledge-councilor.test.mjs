import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { IMPROVEMENT_PLEDGE_PREFIX, IMPROVEMENT_PLEDGE_NOTE, councilQaImprovementPledgeSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "王明哲", outcome: "會加強巡邏", event_date: "2026-03-01", case_number: "第4屆第7次定期會 業務質詢" },
  { id: 2, kind: "council_qa", proposer: "李大華", outcome: "將改善號誌", event_date: "2026-04-01", case_number: "第4屆第7次定期會 業務質詢" },
  { id: 3, kind: "council_qa", proposer: "王明哲", outcome: "會強化宣導", event_date: "2026-05-01", case_number: "第4屆第8次定期會 市政總質詢" },
  { id: 4, kind: "council_qa", proposer: "王明哲", outcome: "將增設監視器", event_date: "2026-06-01", case_number: "第4屆第8次定期會 業務質詢" },
];

const councilorOnlyText = IMPROVEMENT_PLEDGE_PREFIX + "的質詢問答 3 筆（只計王明哲議員，依日期由新到舊列前 3 筆，未標示日期者排在後面）：2026-06-01 王明哲議員問，警察局答「將增設監視器」（承諾用語：將增設）；2026-05-01 王明哲議員問，警察局答「會強化宣導」（承諾用語：會強化）；2026-03-01 王明哲議員問，警察局答「會加強巡邏」（承諾用語：會加強）。" + IMPROVEMENT_PLEDGE_NOTE;

test("councilQaImprovementPledgeSentence scopes to the asked councilor", () => {
  const result = councilQaImprovementPledgeSentence(records, { councilor: "王明哲" });
  assert.equal(result.text, councilorOnlyText);
  assert.deepEqual(result.record_ids, [4, 3, 1]);
});

test("councilQaImprovementPledgeSentence combines councilor and meeting type scopes", () => {
  const result = councilQaImprovementPledgeSentence(records, { councilor: "王明哲", meetingType: "業務質詢" });
  assert.equal(result.text, IMPROVEMENT_PLEDGE_PREFIX + "的質詢問答 2 筆（只計王明哲議員、案號含「業務質詢」的紀錄，依日期由新到舊列前 2 筆，未標示日期者排在後面）：2026-06-01 王明哲議員問，警察局答「將增設監視器」（承諾用語：將增設）；2026-03-01 王明哲議員問，警察局答「會加強巡邏」（承諾用語：會加強）。" + IMPROVEMENT_PLEDGE_NOTE);
  assert.deepEqual(result.record_ids, [4, 1]);
});

test("councilQaImprovementPledgeSentence keeps the councilor scope when the meeting type does not match", () => {
  const result = councilQaImprovementPledgeSentence(records, { councilor: "王明哲", meetingType: "工作報告" });
  assert.equal(result.text, councilorOnlyText);
  assert.deepEqual(result.record_ids, [4, 3, 1]);
});

test("councilQaImprovementPledgeSentence keeps every record without a matching councilor", () => {
  for (const options of [undefined, {}, { councilor: "" }, { councilor: null }, { councilor: "陳一二" }]) {
    const result = councilQaImprovementPledgeSentence(records, options);
    assert.ok(result.text.startsWith(IMPROVEMENT_PLEDGE_PREFIX + "的質詢問答 4 筆（依日期由新到舊"));
    assert.deepEqual(result.record_ids, [4, 3, 2, 1]);
  }
});

test("national-ask scopes the improvement pledge sentence by the asked councilor", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaImprovementPledgeSentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
