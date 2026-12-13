import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { councilQaUnclearReplySentence, UNCLEAR_REPLY_PREFIX, UNCLEAR_REPLY_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：增設監視器", outcome: "會研議增設。", event_date: "2026-09-10", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 2, kind: "council_qa", proposer: "吳佩芸", title: "吳佩芸議員問警察局：警力不足", outcome: "將評估調整。", event_date: "2026-09-20", case_number: "第4屆第8次定期會 市政總質詢" },
  { id: 3, kind: "council_qa", proposer: "李大華", title: "李大華議員問警察局：交通違規", outcome: "審慎檢討中。", event_date: "2026-08-01", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 4, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：增設監視器", outcome: "研議增設 30 支。", event_date: "2026-09-25", case_number: "第4屆第8次定期會 業務質詢" },
];

const unscoped = {
  text: UNCLEAR_REPLY_PREFIX + "的質詢問答 3 筆（依日期由新到舊列前 3 筆，未標示日期者排在後面）：2026-09-20 吳佩芸議員問「警力不足」，警察局答「將評估調整。」（用語：評估）；2026-09-10 王大明議員問「增設監視器」，警察局答「會研議增設。」（用語：研議）；2026-08-01 李大華議員問「交通違規」，警察局答「審慎檢討中。」（用語：檢討、審慎）。" + UNCLEAR_REPLY_NOTE,
  record_ids: [2, 1, 3],
};

test("councilQaUnclearReplySentence limits records to the asked meeting type", () => {
  assert.deepEqual(councilQaUnclearReplySentence(records, { meetingType: "業務質詢" }), {
    text: UNCLEAR_REPLY_PREFIX + "的質詢問答 2 筆（只計案號含「業務質詢」的紀錄，依日期由新到舊列前 2 筆，未標示日期者排在後面）：2026-09-10 王大明議員問「增設監視器」，警察局答「會研議增設。」（用語：研議）；2026-08-01 李大華議員問「交通違規」，警察局答「審慎檢討中。」（用語：檢討、審慎）。" + UNCLEAR_REPLY_NOTE,
    record_ids: [1, 3],
  });
});

test("councilQaUnclearReplySentence without an effective meeting type lists all eligible records", () => {
  for (const options of [undefined, null, { meetingType: null }, { meetingType: "工作報告" }]) {
    assert.deepEqual(councilQaUnclearReplySentence(records, options), unscoped);
  }
});

test("councilQaUnclearReplySentence returns null for empty records with a meeting type", () => {
  assert.equal(councilQaUnclearReplySentence([], { meetingType: "業務質詢" }), null);
});

test("national-ask passes the asked meeting type to the unclear reply sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaUnclearReplySentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
