import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { applyEarlierReplies, earlierRepliesSentence } from "../../../workers/query-gateway/src/national-lead.js";

const R1 = { id: 1, kind: "council_qa", title: "路口監視器增設", proposer: "王大明", outcome: "今年將增設50處監視器", event_date: "2026-05-01" };
const R2 = { id: 2, kind: "council_qa", title: "監視器故障維修", proposer: "李小華議員", outcome: "已請廠商限期修復", event_date: "2025-10-02" };
const R3 = { id: 3, kind: "council_qa", title: "監視器調閱", proposer: "陳美玲", outcome: "依規定辦理調閱", event_date: "2024-03-15" };
const R4 = { id: 4, kind: "council_qa", title: "監視器老舊", proposer: "張三豐", outcome: "", event_date: "2026-06-01" };
const R5 = { id: 5, kind: "bill", title: "監視器預算", outcome: "照案通過", event_date: "2026-07-01" };
const filters = { q: "監視器" };
const question = "臺中市警察局對監視器的質詢怎麼答？";
const TEXT = "較早的答復還有：2025-10-02 李小華議員問「監視器故障維修」時答「已請廠商限期修復」；2024-03-15 陳美玲議員問「監視器調閱」時答「依規定辦理調閱」。";

test("lists up to two earlier different replies after the lead", () => {
  assert.deepEqual(earlierRepliesSentence([R1, R2, R3, R4, R5], question, filters), { text: TEXT, record_ids: [2, 3] });
});

test("skips an earlier reply identical to the lead's reply", () => {
  const R6 = { id: 6, kind: "council_qa", title: "監視器", proposer: "趙六", outcome: "今年將增設50處監視器", event_date: "2026-01-01" };
  assert.deepEqual(earlierRepliesSentence([R1, R2, R3, R4, R5, R6], question, filters).record_ids, [2, 3]);
});

test("returns null when only one reply remains after councilor scoping", () => {
  assert.equal(earlierRepliesSentence([R1, R2, R3, R4, R5], "王大明議員問監視器時警察局怎麼答？", filters), null);
});

test("returns null for change, figures, unanswered and invalid questions", () => {
  for (const q of ["警察局對監視器的答復前後說法一致嗎？", "警察局對監視器的答復提過哪些數字？", "哪些監視器質詢警察局還沒答復？", null]) {
    assert.equal(earlierRepliesSentence([R1, R2, R3, R4, R5], q, filters), null);
  }
  assert.equal(earlierRepliesSentence(null, question, filters), null);
});

test("keeps the full earlier reply in source_text when clipped", () => {
  const long = { id: 6, kind: "council_qa", title: "甲".repeat(30), proposer: "趙六", outcome: "不同的答復內容", event_date: "2025-01-01" };
  const result = earlierRepliesSentence([R1, long], question);
  assert.ok(result.text.includes(`「${"甲".repeat(19)}…」`));
  assert.ok(result.source_text.includes("甲".repeat(30)));
});

test("applyEarlierReplies inserts the sentence right after the reply lead", () => {
  const lead = { text: "警察局最近一次答復在 2026-05-01，王大明議員問「路口監視器增設」時答「今年將增設50處監視器」。", record_ids: [1] };
  const sentences = [lead, { text: "其他", record_ids: [1] }];
  const applied = applyEarlierReplies(sentences, [R1, R2, R3, R4, R5], question, filters);
  assert.equal(applied.length, 3);
  assert.strictEqual(applied[0], lead);
  assert.deepEqual(applied[1], { text: TEXT, record_ids: [2, 3] });
  assert.deepEqual(applied[2], { text: "其他", record_ids: [1] });
});

test("applyEarlierReplies returns the same sentences when no lead matches", () => {
  const sentences = [{ text: "其他", record_ids: [1] }];
  assert.strictEqual(applyEarlierReplies(sentences, [R1, R2, R3], question, filters), sentences);
  assert.strictEqual(applyEarlierReplies(null, [R1, R2, R3], question, filters), null);
});

test("the ask pipeline applies earlier replies after the template lead", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("applyEarlierReplies(answer.sentences, result.records, question, filters)"));
});
