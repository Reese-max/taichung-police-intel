import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { catalogLatestMeetingLeadSentence, applyCatalogLatestMeetingLead } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const K1 = { id: 1, kind: "council_transcript", title: "甲", proposer: "王大同、林小華", event_date: "2026-10-20", case_number: "質詢答復譯文稿（警消衛環部門）" };
const K2 = { id: 2, kind: "council_transcript", title: "乙", proposer: "林小華、陳志明", event_date: "2026-10-20", case_number: "質詢答復譯文稿（警消衛環部門）" };
const K3 = { id: 3, kind: "council_transcript", title: "丙", proposer: "張美玲", event_date: "2026-11-02", case_number: "質詢答復譯文稿（市政總質詢）" };
const records = [K1, K2, K3];
const q1 = "高雄市議會最近一次警消衛環部門業務質詢是哪一天？有哪些議員發言？";
const q2 = "高雄市議會最近一次質詢有哪些議員？";
const expected1 = { text: "最近一次是 2026-10-20，場次：質詢答復譯文稿（警消衛環部門），列名議員：王大同、林小華、陳志明；本站只收目錄資料，發言與答復內容請開官方原文查閱。", record_ids: [1, 2] };
const expected2 = { text: "最近一次是 2026-11-02，場次：質詢答復譯文稿（市政總質詢），列名議員：張美玲；本站只收目錄資料，發言與答復內容請開官方原文查閱。", record_ids: [3] };

test("catalog latest meeting narrows by meeting keyword and lists councilors", () => {
  assert.deepEqual(catalogLatestMeetingLeadSentence(records, q1), expected1);
  assert.deepEqual(catalogLatestMeetingLeadSentence(records, q2), expected2);
});

test("catalog lead never contains record titles", () => {
  for (const lead of [catalogLatestMeetingLeadSentence(records, q1), catalogLatestMeetingLeadSentence(records, q2)]) {
    for (const title of ["甲", "乙", "丙"]) assert.ok(!lead.text.includes(title));
  }
});

test("more than forty same-day councilors are truncated", () => {
  const surnames = "王李張陳林黃吳劉蔡楊許鄭謝郭洪邱曾廖賴周徐蘇葉莊呂江何蕭羅高潘簡朱鍾彭游詹胡施沈余盧方程柯";
  const names = [...surnames].map(surname => `${surname}明某`);
  const sameDay = names.map((name, index) => ({ id: index + 1, kind: "council_transcript", title: `題${index}`, proposer: name, event_date: "2026-10-20", case_number: "質詢答復譯文稿（市政總質詢）" }));
  const lead = catalogLatestMeetingLeadSentence(sameDay, q2);
  assert.ok(lead.text.includes("等 45 位"));
  for (const name of names.slice(0, 40)) assert.ok(lead.text.includes(name));
  assert.ok(!lead.text.includes(names[40]));
  assert.ok(!lead.text.includes(names[44]));
});

test("unrelated questions and ineligible records have no lead", () => {
  for (const q of ["高雄市議會有哪些議員發言？", "最近一次審查的議案有哪些？", null]) {
    assert.equal(catalogLatestMeetingLeadSentence(records, q), null);
  }
  const withQa = [...records, { id: 9, kind: "council_qa", title: "x", proposer: "王大同", event_date: "2026-12-01" }];
  assert.equal(catalogLatestMeetingLeadSentence(withQa, q1), null);
  assert.equal(catalogLatestMeetingLeadSentence(records.map(record => ({ ...record, event_date: null })), q1), null);
  assert.equal(catalogLatestMeetingLeadSentence(records.map(record => ({ ...record, proposer: "" })), q1), null);
});

test("apply replaces generic lead or prepends and preserves nonmatches", () => {
  const sentences = [{ text: "相關紀錄包括「甲」。", record_ids: [1] }, { text: "其他", record_ids: [1] }];
  const result = applyCatalogLatestMeetingLead(sentences, records, q1);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], expected1);
  assert.deepEqual(result[1], sentences[1]);
  assert.equal(applyCatalogLatestMeetingLead([{ text: "其他內容。", record_ids: [1] }], records, q1).length, 2);
  assert.strictEqual(applyCatalogLatestMeetingLead(sentences, records, "高雄市議會有哪些議員發言？"), sentences);
  assert.equal(applyCatalogLatestMeetingLead(null, records, q1), null);
  assert.equal(applyCatalogLatestMeetingLead(undefined, records, q1), undefined);
});

test("national ask applies the catalog latest meeting lead", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("applyCatalogLatestMeetingLead(answer.sentences, result.records, question)"));
});
