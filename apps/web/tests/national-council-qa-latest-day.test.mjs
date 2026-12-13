import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { LATEST_DAY_PREFIX, LATEST_DAY_NOTE, councilQaLatestDaySentence, councilQaIntentPrefix } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "吳佩芸", authority: "李警察局長", title: "吳佩芸議員問警察局：路口監視器增設進度", outcome: "本局將於會後提供 書面資料。", event_date: "2026-10-15" },
  { id: 2, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：詐騙案件破獲情形", outcome: "已成立專責小組。", event_date: "2026-10-15T00:00:00" },
  { id: 3, kind: "council_qa", proposer: "吳佩芸", title: "吳佩芸議員問警察局：酒駕取締", outcome: "持續取締。", event_date: "2026-09-01" },
  { id: 4, kind: "bill", title: "警察宿舍", event_date: "2026-11-01" },
  { id: 5, kind: "council_qa", title: "林小華議員問警察局：交通違規", outcome: "研議中。", event_date: null },
];

test("councilQaLatestDaySentence lists only the council_qa exchanges from the newest dated day", () => {
  assert.deepEqual(councilQaLatestDaySentence(records), {
    text: "最近一次質詢日的質詢問答：2026-10-15 共 2 筆：吳佩芸議員問「路口監視器增設進度」，李警察局長答「本局將於會後提供 書面資料。」（承諾用語：會後提供、書面資料）；王大明議員問「詐騙案件破獲情形」，警察局答「已成立專責小組。」。" + LATEST_DAY_NOTE,
    record_ids: [1, 2],
  });
});

test("councilQaLatestDaySentence shows only the first 3 exchanges of a busy day", () => {
  const result = councilQaLatestDaySentence([
    { id: 11, kind: "council_qa", outcome: "已處理。", event_date: "2026-03-01" },
    { id: 12, kind: "council_qa", outcome: "已處理。", event_date: "2026-03-01" },
    { id: 13, kind: "council_qa", outcome: "已處理。", event_date: "2026-03-01" },
    { id: 14, kind: "council_qa", outcome: "已處理。", event_date: "2026-03-01" },
  ]);
  assert.ok(result.text.includes("共 4 筆（列前 3 筆）"));
  assert.deepEqual(result.record_ids, [11, 12, 13]);
});

test("councilQaLatestDaySentence returns null when there is no dated council_qa", () => {
  assert.equal(councilQaLatestDaySentence(null), null);
  assert.equal(councilQaLatestDaySentence([]), null);
  assert.equal(councilQaLatestDaySentence([records[3], records[4]]), null);
});

test("councilQaIntentPrefix maps most-recent-session questions to the latest day sentence", () => {
  assert.equal(
    councilQaIntentPrefix("臺中市議會吳佩芸議員最近一次質詢警察局是什麼時候？問了哪些議題？"),
    LATEST_DAY_PREFIX);
  assert.equal(
    councilQaIntentPrefix("王大明議員上次問警察局什麼？"),
    LATEST_DAY_PREFIX);
  assert.equal(
    councilQaIntentPrefix("臺中市警察局在最近一次業務質詢中，答應會後提供哪些資料給哪位議員？"),
    "答復中含會後追蹤承諾");
});

test("national-ask appends the latest day sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaLatestDaySentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
