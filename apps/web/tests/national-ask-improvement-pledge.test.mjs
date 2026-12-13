import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { IMPROVEMENT_PLEDGE_PREFIX, IMPROVEMENT_PLEDGE_NOTE, councilQaImprovementPledgeSentence, councilQaIntentPrefix, promoteCouncilQaIntentSentence, REASK_PREFIX } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "陳雅倫", authority: "廖警察局長", outcome: "本局會加強 巡邏，並持續加強取締。", event_date: "2026-09-03" },
  { id: 2, kind: "council_qa", outcome: "已增設監視器 120 支。", event_date: "2026-10-01" },
  { id: 3, kind: "council_qa", proposer: "李大華", outcome: "將改善路口號誌。", event_date: "2026-10-05T00:00:00" },
  { id: 4, kind: "bill", outcome: "會加強", event_date: "2026-11-01" },
  { id: 5, kind: "council_qa", outcome: "會強化宣導。", event_date: null },
];

test("councilQaImprovementPledgeSentence lists council_qa answers containing improvement pledges", () => {
  assert.deepEqual(councilQaImprovementPledgeSentence(records), {
    text: "答復中含改善或加強承諾的質詢問答 3 筆（依日期由新到舊列前 3 筆，未標示日期者排在後面）：2026-10-05 李大華議員問，警察局答「將改善路口號誌。」（承諾用語：將改善）；2026-09-03 陳雅倫議員問，廖警察局長答「本局會加強 巡邏，並持續加強取締。」（承諾用語：會加強、持續加強）；日期未標示 警察局答「會強化宣導。」（承諾用語：會強化）。" + IMPROVEMENT_PLEDGE_NOTE,
    record_ids: [3, 1, 5],
  });
});

test("councilQaImprovementPledgeSentence shows only the first 3 of 4 dated records", () => {
  const result = councilQaImprovementPledgeSentence([
    { id: 1, kind: "council_qa", outcome: "會加強巡邏", event_date: "2026-01-01" },
    { id: 2, kind: "council_qa", outcome: "會加強巡邏", event_date: "2026-02-01" },
    { id: 3, kind: "council_qa", outcome: "會加強巡邏", event_date: "2026-03-01" },
    { id: 4, kind: "council_qa", outcome: "會加強巡邏", event_date: "2026-04-01" },
  ]);
  assert.ok(result.text.includes("4 筆（依日期由新到舊列前 3 筆"));
  assert.deepEqual(result.record_ids, [4, 3, 2, 1]);
});

test("councilQaImprovementPledgeSentence returns null when there is nothing to show", () => {
  assert.equal(councilQaImprovementPledgeSentence(null), null);
  assert.equal(councilQaImprovementPledgeSentence([]), null);
  assert.equal(councilQaImprovementPledgeSentence([
    { id: 1, kind: "council_qa", outcome: "已完成。", event_date: "2026-01-01" },
  ]), null);
});

test("councilQaIntentPrefix maps improvement-commitment questions to the pledge sentence", () => {
  assert.equal(
    councilQaIntentPrefix("桃園市警察局長在工作報告中承諾要改善的事項有哪些？"),
    IMPROVEMENT_PLEDGE_PREFIX);
  assert.equal(
    councilQaIntentPrefix("臺中市警察局在最近一次業務質詢中，答應會後提供哪些資料給哪位議員？"),
    "答復中含會後追蹤承諾");
  assert.equal(
    councilQaIntentPrefix("臺中市警察局過去承諾過的事，議員後來有再追問嗎？"),
    REASK_PREFIX);
});

test("promoteCouncilQaIntentSentence promotes the pledge sentence for improvement questions", () => {
  const promoted = promoteCouncilQaIntentSentence([
    { text: "共找到 3 筆", record_ids: [] },
    { text: "其他", record_ids: [] },
    { text: IMPROVEMENT_PLEDGE_PREFIX + "的質詢問答 1 筆", record_ids: [1] },
  ], "桃園市警察局長在工作報告中承諾要改善的事項有哪些？");
  assert.ok(promoted[1].text.startsWith(IMPROVEMENT_PLEDGE_PREFIX));
});

test("national-ask appends the improvement pledge sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaImprovementPledgeSentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
