import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { UNCLEAR_REPLY_PREFIX, UNCLEAR_REPLY_NOTE, councilQaUnclearReplySentence } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：增設監視器", outcome: "將研議增設監視器。", event_date: "2026-08-06", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 2, kind: "council_qa", proposer: "林小華", title: "林小華議員問警察局：警力不足", outcome: "將審慎評估。", event_date: "2026-09-29", case_number: "第4屆第8次定期會 市政總質詢" },
  { id: 3, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：酒駕取締", outcome: "將檢討現行作法。", event_date: "2026-08-30", case_number: "第4屆第8次定期會 市政總質詢" },
  { id: 4, kind: "council_qa", proposer: "林小華", title: "林小華議員問警察局：詐騙", outcome: "持續研究辦理。", event_date: "2026-10-01", case_number: "第4屆第8次定期會 業務質詢" },
];

const councilorOnly = {
  text: UNCLEAR_REPLY_PREFIX + "的質詢問答 2 筆（只計王大明議員的紀錄，依日期由新到舊列前 2 筆，未標示日期者排在後面）：2026-08-30 王大明議員問「酒駕取締」，警察局答「將檢討現行作法。」（用語：檢討）；2026-08-06 王大明議員問「增設監視器」，警察局答「將研議增設監視器。」（用語：研議）。" + UNCLEAR_REPLY_NOTE,
  record_ids: [3, 1],
};

test("councilQaUnclearReplySentence scopes records to the asked councilor", () => {
  assert.deepEqual(councilQaUnclearReplySentence(records, { councilor: "王大明" }), councilorOnly);
});

test("councilQaUnclearReplySentence combines the councilor and meeting type scopes", () => {
  assert.deepEqual(councilQaUnclearReplySentence(records, { councilor: "王大明", meetingType: "業務質詢" }), {
    text: UNCLEAR_REPLY_PREFIX + "的質詢問答 1 筆（只計王大明議員、案號含「業務質詢」的紀錄，依日期由新到舊列前 1 筆，未標示日期者排在後面）：2026-08-06 王大明議員問「增設監視器」，警察局答「將研議增設監視器。」（用語：研議）。" + UNCLEAR_REPLY_NOTE,
    record_ids: [1],
  });
});

test("councilQaUnclearReplySentence keeps the councilor scope when the meeting type has no match", () => {
  assert.deepEqual(councilQaUnclearReplySentence(records, { councilor: "王大明", meetingType: "工作報告" }), councilorOnly);
});

test("councilQaUnclearReplySentence without an effective councilor lists all eligible records", () => {
  for (const options of [undefined, null, {}, { councilor: "" }, { councilor: null }, { councilor: "陳一二" }]) {
    const result = councilQaUnclearReplySentence(records, options);
    assert.ok(result.text.startsWith(UNCLEAR_REPLY_PREFIX + "的質詢問答 4 筆（依日期由新到舊"));
    assert.deepEqual(result.record_ids, [4, 2, 3]);
  }
});

test("councilQaUnclearReplySentence scopes to the meeting type without a councilor", () => {
  const result = councilQaUnclearReplySentence(records, { meetingType: "業務質詢" });
  assert.ok(result.text.startsWith(UNCLEAR_REPLY_PREFIX + "的質詢問答 2 筆（只計案號含「業務質詢」的紀錄，"));
  assert.deepEqual(result.record_ids, [4, 1]);
});

test("national-ask passes the asked councilor to the unclear reply sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaUnclearReplySentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
