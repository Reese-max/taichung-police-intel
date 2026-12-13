import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { LATEST_FOLLOWUP_NOTE, asksLatestFollowup, councilQaLatestDayFollowupSentence } from "../../../workers/query-gateway/src/national-forecast.js";

test("councilQaLatestDayFollowupSentence lists pledges made on the latest day only", () => {
  assert.deepEqual(councilQaLatestDayFollowupSentence([
    { id: 1, kind: "council_qa", proposer: "吳佩芸", authority: "李警察局長", title: "吳佩芸議員問警察局：路口監視器增設進度", outcome: "本局將於會後提供 書面資料。", event_date: "2026-10-15" },
    { id: 2, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：詐騙案件破獲情形", outcome: "已成立專責小組。", event_date: "2026-10-15T00:00:00" },
    { id: 3, kind: "council_qa", proposer: "吳佩芸", title: "吳佩芸議員問警察局：酒駕取締", outcome: "會後提供資料。", event_date: "2026-09-01" },
    { id: 4, kind: "bill", title: "警察宿舍", event_date: "2026-11-01" },
  ]), {
    text: "最近一次質詢日的會後追蹤承諾：2026-10-15 共 2 筆質詢問答，其中 1 筆答復含承諾用語：吳佩芸議員問「路口監視器增設進度」，李警察局長答「本局將於會後提供 書面資料。」（承諾用語：會後提供、書面資料）。" + LATEST_FOLLOWUP_NOTE,
    record_ids: [1],
  });
});

test("councilQaLatestDayFollowupSentence reports when the latest day has no pledges", () => {
  assert.deepEqual(councilQaLatestDayFollowupSentence([
    { id: 21, kind: "council_qa", outcome: "已處理。", event_date: "2026-05-02" },
    { id: 22, kind: "council_qa", outcome: "持續辦理。", event_date: "2026-05-02" },
    { id: 23, kind: "council_qa", outcome: "會後提供資料。", event_date: "2026-04-01" },
  ]), {
    text: "最近一次質詢日的會後追蹤承諾：2026-05-02 共 2 筆質詢問答，答復都沒有會後提供、書面資料等承諾用語。" + LATEST_FOLLOWUP_NOTE,
    record_ids: [21, 22],
  });
});

test("councilQaLatestDayFollowupSentence shows only the first 3 of 4 same-day pledges", () => {
  const records = [31, 32, 33, 34].map(id => ({
    id, kind: "council_qa", outcome: "會後提供。", event_date: "2026-03-01",
  }));
  const result = councilQaLatestDayFollowupSentence(records);
  assert.ok(result.text.includes("其中 4 筆答復含承諾用語（列前 3 筆）"));
  assert.deepEqual(result.record_ids, [31, 32, 33]);
});

test("councilQaLatestDayFollowupSentence returns null when there is nothing to show", () => {
  assert.equal(councilQaLatestDayFollowupSentence(null), null);
  assert.equal(councilQaLatestDayFollowupSentence([]), null);
  assert.equal(councilQaLatestDayFollowupSentence([
    { id: 5, kind: "council_qa", outcome: "研議中。", event_date: null },
  ]), null);
});

test("asksLatestFollowup matches follow-up asks about the latest session", () => {
  assert.equal(asksLatestFollowup("臺中市警察局在最近一次業務質詢中，答應會後提供哪些資料給哪位議員？"), true);
  assert.equal(asksLatestFollowup("臺中市警察局答應會後提供哪些資料？"), false);
  assert.equal(asksLatestFollowup("王大明議員上次問警察局什麼？"), false);
  assert.equal(asksLatestFollowup(null), false);
});

test("national-ask appends the latest-day follow-up sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaLatestDayFollowupSentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
  assert.ok(source.includes("asksLatestFollowup(question)"));
});
