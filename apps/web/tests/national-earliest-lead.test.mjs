import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { earliestAskedLeadSentence, applyEarliestAskedLead } from "../../../workers/query-gateway/src/national-earliest-lead.js";

const A = { id: 1, kind: "council_qa", title: "路口監視器故障", proposer: "陳雅倫", event_date: "2026-09-10" };
const B = { id: 2, kind: "council_qa", title: "監視器調閱流程", proposer: "陳雅倫議員", event_date: "2026-03-02" };
const C = { id: 3, kind: "council_written_interpellation", title: "監視器汰換", proposer: "李四", event_date: "2026-01-15" };
const D = { id: 4, kind: "bill", title: "監視器", proposer: "陳雅倫", event_date: "2025-01-01" };
const E = { id: 5, kind: "council_written_interpellation", title: "監視器維修", proposer: "陳雅倫、王五", event_date: "2026-03-02" };
const records = [A, B, C, D, E];
const question = "陳雅倫議員第一次質詢監視器是什麼時候？";

test("first-time questions lead with the councilor's earliest dated question", () => {
  assert.deepEqual(earliestAskedLeadSentence(records, question, false),
    { text: "陳雅倫議員在本頁紀錄中最早一次質詢是 2026-03-02，問了「監視器調閱流程」、「監視器維修」；這是依本站收錄紀錄判斷，本站收錄以前的質詢查不到。", record_ids: [2, 5] });
});

test("no councilor in the question scopes to the council's earliest record", () => {
  assert.deepEqual(earliestAskedLeadSentence(records, "臺中市議會最早是什麼時候開始質詢監視器？", false),
    { text: "本頁紀錄中最早一次質詢是 2026-01-15，議員問了「監視器汰換」；這是依本站收錄紀錄判斷，本站收錄以前的質詢查不到。", record_ids: [3] });
});

test("hasMore tail warns earlier records may be off the page", () => {
  const result = earliestAskedLeadSentence(records, question, true);
  assert.ok(result.text.endsWith("；本頁只列出部分符合條件的紀錄，更早的紀錄可能不在本頁，請到查詢頁載入更多再確認。"));
  assert.deepEqual(result.record_ids, [2, 5]);
});

test("undated records are disclosed and excluded from comparison", () => {
  const F = { id: 6, kind: "council_qa", title: "監視器", proposer: "陳雅倫", event_date: null };
  assert.deepEqual(earliestAskedLeadSentence([...records, F], question, false),
    { text: "陳雅倫議員在本頁紀錄中最早一次質詢是 2026-03-02，問了「監視器調閱流程」、「監視器維修」，另有 1 筆未標示日期、未列入比較；這是依本站收錄紀錄判斷，本站收錄以前的質詢查不到。", record_ids: [2, 5] });
});

test("long title truncates in text and stays full in source_text", () => {
  const F = { id: 7, kind: "council_qa", title: "甲".repeat(40), proposer: "陳雅倫", event_date: "2026-01-01" };
  const result = earliestAskedLeadSentence([F], question, false);
  assert.ok(result.text.includes(`「${"甲".repeat(29)}…」`));
  assert.ok(result.source_text.includes("甲".repeat(40)));
});

test("null for excluded intents and bad input", () => {
  assert.equal(earliestAskedLeadSentence(records, "陳雅倫議員最近一次質詢監視器是什麼時候？", false), null);
  assert.equal(earliestAskedLeadSentence(records, "陳雅倫議員第一次質詢監視器時，警察局怎麼答？", false), null);
  assert.equal(earliestAskedLeadSentence(records, "陳雅倫議員問過哪些監視器質詢？", false), null);
  assert.equal(earliestAskedLeadSentence(records, null, false), null);
  assert.equal(earliestAskedLeadSentence(null, question, false), null);
  assert.equal(earliestAskedLeadSentence([D], question, false), null);
});

test("apply replaces generic lead or prepends and preserves nonmatching input", () => {
  const lead = earliestAskedLeadSentence(records, question, false);
  const generic = [{ text: "本頁有 2 筆議會質詢問答。", record_ids: [1] }, { text: "其他", record_ids: [1] }];
  const replaced = applyEarliestAskedLead(generic, records, question, false);
  assert.equal(replaced.length, 2);
  assert.deepEqual(replaced[0], lead);
  assert.deepEqual(replaced[1], generic[1]);
  const other = [{ text: "其他內容。", record_ids: [1] }];
  assert.equal(applyEarliestAskedLead(other, records, question, false).length, 2);
  assert.strictEqual(applyEarliestAskedLead(other, records, "陳雅倫議員問過哪些監視器質詢？", false), other);
  assert.equal(applyEarliestAskedLead(null, records, question, false), null);
});

test("integration includes the lead", () => {
  assert.ok(readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8")
    .includes("applyEarliestAskedLead(answer.sentences, result.records, question, typeof result.next_cursor === \"string\")"));
});
