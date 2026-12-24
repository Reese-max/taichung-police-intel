import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { councilorAskedCountLeadSentence, applyCouncilorAskedCountLead } from "../../../workers/query-gateway/src/national-councilor-count-lead.js";

const A = { id: 1, kind: "council_qa", title: "路口監視器故障", proposer: "陳雅倫", event_date: "2026-09-10" };
const B = { id: 2, kind: "council_qa", title: "監視器調閱流程", proposer: "陳雅倫議員", event_date: "2026-03-02" };
const C = { id: 3, kind: "council_written_interpellation", title: "監視器汰換", proposer: "李四", event_date: "2026-10-01" };
const D = { id: 4, kind: "bill", title: "監視器", proposer: "陳雅倫", event_date: "2026-11-01" };
const E = { id: 5, kind: "council_written_interpellation", title: "監視器維修", proposer: "陳雅倫、王五", event_date: "2026-09-10" };
const records = [A, B, C, D, E];
const question = "陳雅倫議員質詢過監視器幾次？";

test("how-many-times questions lead with the named councilor's count and date spread", () => {
  const expected = { text: "陳雅倫議員在本頁符合條件的紀錄中有 3 筆質詢紀錄，分布在 2 個質詢日期（2026-03-02 至 2026-09-10），最近一筆是 2026-09-10「路口監視器故障」；這是本頁紀錄筆數，不是議會官方統計。", record_ids: [1, 2, 5] };
  assert.deepEqual(councilorAskedCountLeadSentence(records, question), expected);
  assert.deepEqual(councilorAskedCountLeadSentence(records, "陳雅倫議員問了警察局多少次監視器？"), expected);
});

test("single date names the date", () => {
  assert.deepEqual(councilorAskedCountLeadSentence([A], "陳雅倫議員質詢過幾次？"),
    { text: "陳雅倫議員在本頁符合條件的紀錄中有 1 筆質詢紀錄，質詢日期 2026-09-10，最近一筆是 2026-09-10「路口監視器故障」；這是本頁紀錄筆數，不是議會官方統計。", record_ids: [1] });
});

test("undated records are counted apart from the date spread", () => {
  const F = { id: 6, kind: "council_qa", title: "監視器", proposer: "趙六", event_date: null };
  const G = { id: 7, kind: "council_qa", title: "酒駕", proposer: "趙六", event_date: "2026-05-01" };
  assert.deepEqual(councilorAskedCountLeadSentence([F, G], "趙六議員問過幾次？"),
    { text: "趙六議員在本頁符合條件的紀錄中有 2 筆質詢紀錄，質詢日期 2026-05-01，另 1 筆未標示日期，最近一筆是 2026-05-01「酒駕」；這是本頁紀錄筆數，不是議會官方統計。", record_ids: [7, 6] });
  assert.deepEqual(councilorAskedCountLeadSentence([F], "趙六議員問過幾次？"),
    { text: "趙六議員在本頁符合條件的紀錄中有 1 筆質詢紀錄，都未標示日期，最近一筆是 「監視器」（日期未標示）；這是本頁紀錄筆數，不是議會官方統計。", record_ids: [6] });
});

test("long title truncates in text and stays full in source_text", () => {
  const F = { id: 8, kind: "council_qa", title: "甲".repeat(40), proposer: "陳雅倫", event_date: "2026-01-01" };
  const result = councilorAskedCountLeadSentence([F], question);
  assert.ok(result.text.includes(`「${"甲".repeat(29)}…」`));
  assert.ok(result.source_text.includes("甲".repeat(40)));
});

test("null for excluded intents and bad input", () => {
  assert.equal(councilorAskedCountLeadSentence(records, "陳雅倫議員問過哪些監視器質詢？"), null);
  assert.equal(councilorAskedCountLeadSentence(records, "哪位議員問過幾次監視器？"), null);
  assert.equal(councilorAskedCountLeadSentence(records, "陳雅倫議員有沒有問過監視器？"), null);
  assert.equal(councilorAskedCountLeadSentence(records, "陳雅倫議員問過幾次監視器，警察局怎麼答？"), null);
  assert.equal(councilorAskedCountLeadSentence(records, "王小明議員質詢過幾次？"), null);
  assert.equal(councilorAskedCountLeadSentence(records, "陳雅倫議員最近一次質詢是哪天，問過幾次？"), null);
  assert.equal(councilorAskedCountLeadSentence(records, "陳雅倫議員問過監視器的事？"), null);
  assert.equal(councilorAskedCountLeadSentence(records, null), null);
  assert.equal(councilorAskedCountLeadSentence(null, question), null);
});

test("apply replaces generic lead or prepends and preserves nonmatching input", () => {
  const lead = councilorAskedCountLeadSentence(records, question);
  const generic = [{ text: "本頁有 2 筆議會質詢問答。", record_ids: [1] }, { text: "其他", record_ids: [1] }];
  const replaced = applyCouncilorAskedCountLead(generic, records, question);
  assert.equal(replaced.length, 2);
  assert.deepEqual(replaced[0], lead);
  assert.deepEqual(replaced[1], generic[1]);
  const other = [{ text: "其他內容。", record_ids: [1] }];
  assert.equal(applyCouncilorAskedCountLead(other, records, question).length, 2);
  assert.strictEqual(applyCouncilorAskedCountLead(other, records, "王小明議員質詢過幾次？"), other);
  assert.equal(applyCouncilorAskedCountLead(null, records, question), null);
});

test("integration includes the lead", () => {
  assert.ok(readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8").includes("applyCouncilorAskedCountLead(answer.sentences, result.records, question)"));
});
