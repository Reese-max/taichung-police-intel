import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { councilorAskedYesNoLeadSentence, applyCouncilorAskedYesNoLead } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const A = { id: 1, kind: "council_qa", title: "路口監視器故障", proposer: "陳雅倫", event_date: "2026-09-10" };
const B = { id: 2, kind: "council_qa", title: "監視器調閱流程", proposer: "陳雅倫議員", event_date: "2026-03-02" };
const C = { id: 3, kind: "council_written_interpellation", title: "監視器汰換", proposer: "李四", event_date: "2026-10-01" };
const D = { id: 4, kind: "bill", title: "監視器", proposer: "陳雅倫", event_date: "2026-11-01" };
const records = [A, B, C, D];
const question = "陳雅倫議員有沒有質詢過監視器？";

test("yes/no councilor-history questions lead with 有 and the newest dated record", () => {
  const expected = { text: "有。陳雅倫議員在本頁符合條件的紀錄中有 2 筆質詢紀錄（2026-03-02 至 2026-09-10），最近一筆是 2026-09-10「路口監視器故障」。", record_ids: [1, 2] };
  assert.deepEqual(councilorAskedYesNoLeadSentence(records, question), expected);
  assert.deepEqual(councilorAskedYesNoLeadSentence(records, "陳雅倫議員是否曾經問過警察局監視器的問題？"), expected);
});

test("undated newest record is marked 日期未標示", () => {
  const E = { id: 5, kind: "council_qa", title: "監視器", proposer: "趙六", event_date: null };
  assert.deepEqual(councilorAskedYesNoLeadSentence([E], "趙六議員有沒有問過監視器？"),
    { text: "有。趙六議員在本頁符合條件的紀錄中有 1 筆質詢紀錄，最近一筆是 「監視器」（日期未標示）。", record_ids: [5] });
});

test("long title truncates in text and stays full in source_text", () => {
  const F = { id: 6, kind: "council_qa", title: "甲".repeat(40), proposer: "陳雅倫", event_date: "2026-01-01" };
  const result = councilorAskedYesNoLeadSentence([F], question);
  assert.ok(result.text.includes(`「${"甲".repeat(29)}…」`));
  assert.ok(result.source_text.includes("甲".repeat(40)));
});

test("null for excluded intents and bad input", () => {
  assert.equal(councilorAskedYesNoLeadSentence(records, "陳雅倫議員問過哪些監視器質詢？"), null);
  assert.equal(councilorAskedYesNoLeadSentence(records, "哪位議員有沒有問過監視器？"), null);
  assert.equal(councilorAskedYesNoLeadSentence(records, "陳雅倫議員有沒有問過監視器，警察局怎麼答？"), null);
  assert.equal(councilorAskedYesNoLeadSentence(records, "王小明議員有沒有質詢過監視器？"), null);
  assert.equal(councilorAskedYesNoLeadSentence(records, "陳雅倫議員承諾後有沒有再追問？"), null);
  assert.equal(councilorAskedYesNoLeadSentence(records, null), null);
  assert.equal(councilorAskedYesNoLeadSentence(null, question), null);
});

test("apply replaces generic lead or prepends and preserves nonmatching input", () => {
  const lead = councilorAskedYesNoLeadSentence(records, question);
  const generic = [{ text: "本頁有 2 筆議會質詢問答。", record_ids: [1] }, { text: "其他", record_ids: [1] }];
  const replaced = applyCouncilorAskedYesNoLead(generic, records, question);
  assert.equal(replaced.length, 2);
  assert.deepEqual(replaced[0], lead);
  assert.deepEqual(replaced[1], generic[1]);
  const other = [{ text: "其他內容。", record_ids: [1] }];
  assert.equal(applyCouncilorAskedYesNoLead(other, records, question).length, 2);
  assert.strictEqual(applyCouncilorAskedYesNoLead(other, records, "王小明議員有沒有質詢過監視器？"), other);
  assert.equal(applyCouncilorAskedYesNoLead(null, records, question), null);
});

test("integration includes the lead", () => {
  assert.ok(readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8").includes("applyCouncilorAskedYesNoLead(answer.sentences, result.records, question)"));
});
