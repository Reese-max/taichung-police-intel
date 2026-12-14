import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { latestMeetingLeadSentence, applyLatestMeetingLead } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const A = { id: 1, kind: "council_qa", title: "詐騙防制", proposer: "吳佩芸", event_date: "2026-10-01", case_number: "第4屆第6次定期會 業務質詢" };
const B = { id: 2, kind: "council_qa", title: "科技執法", proposer: "吳佩芸", event_date: "2026-10-01", case_number: "第4屆第6次定期會 業務質詢" };
const C = { id: 3, kind: "council_qa", title: "酒駕取締", proposer: "張三豐", event_date: "2026-11-05", case_number: "第4屆第7次定期會 市政總質詢" };
const E = { id: 5, kind: "council_qa", title: "治安熱點", proposer: "吳佩芸", event_date: "2026-09-01", case_number: "第4屆第6次定期會 市政總質詢" };
const records = [A, B, C, E];
const question = "臺中市議會吳佩芸議員最近一次質詢警察局是什麼時候？問了哪些議題？";
const expected = { text: "吳佩芸議員最近一次質詢警察局是 2026-10-01（第4屆第6次定期會 業務質詢），問了「詐騙防制」、「科技執法」。", record_ids: [1, 2] };

test("latest meeting scopes councilor and meeting type", () => {
  assert.deepEqual(latestMeetingLeadSentence(records, question), expected);
  assert.deepEqual(latestMeetingLeadSentence(records, "臺中市議會最近一次質詢警察局問了什麼？"), {
    text: "最近一次質詢警察局是 2026-11-05（第4屆第7次定期會 市政總質詢），議員問了「酒駕取締」。", record_ids: [3],
  });
  const lead = latestMeetingLeadSentence(records, "吳佩芸議員最近一次市政總質詢問了什麼？");
  assert.deepEqual(lead.record_ids, [5]);
  assert.ok(lead.text.startsWith("吳佩芸議員最近一次質詢警察局是 2026-09-01"));
});

test("titles are deduplicated and long titles retain source text", () => {
  const sameDay = ["甲", "乙", "丙", "丁", "甲"].map((title, index) => ({ ...A, id: index + 10, title, case_number: undefined }));
  assert.deepEqual(latestMeetingLeadSentence(sameDay, question), {
    text: "吳佩芸議員最近一次質詢警察局是 2026-10-01，問了「甲」、「乙」、「丙」等 5 筆。", record_ids: [10, 11, 12],
  });
  const lead = latestMeetingLeadSentence([{ ...A, title: "甲".repeat(50) }], question);
  assert.ok(lead.text.includes(`「${"甲".repeat(29)}…」`));
  assert.ok(lead.source_text.includes(`「${"甲".repeat(50)}」`));
});

test("unrelated questions and ineligible records have no lead", () => {
  for (const q of ["哪些議員問過詐騙？", "吳佩芸議員最近一次質詢時警察局怎麼答？", "最近一次審查的議案有哪些？", null]) {
    assert.equal(latestMeetingLeadSentence(records, q), null);
  }
  assert.equal(latestMeetingLeadSentence([{ ...A, event_date: null }], question), null);
});

test("apply replaces generic lead or prepends and preserves nonmatches", () => {
  const sentences = [{ text: "本頁有 4 筆議會質詢問答。", record_ids: [1] }, { text: "其他", record_ids: [1] }];
  const result = applyLatestMeetingLead(sentences, records, question);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], expected);
  assert.deepEqual(result[1], sentences[1]);
  assert.equal(applyLatestMeetingLead([{ text: "其他內容。", record_ids: [1] }], records, question).length, 2);
  assert.strictEqual(applyLatestMeetingLead(sentences, records, "哪些議員問過詐騙？"), sentences);
  assert.equal(applyLatestMeetingLead(null, records, question), null);
  assert.equal(applyLatestMeetingLead(undefined, records, question), undefined);
});

test("national ask applies the latest meeting lead", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("applyLatestMeetingLead(answer.sentences, result.records, question)"));
});
