import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { catalogEveryMeetingLeadSentence, applyCatalogEveryMeetingLead } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const K1 = { id: 1, kind: "council_transcript", title: "甲", proposer: "王大同、林小華", event_date: "2026-09-01", case_number: "質詢答復譯文稿（警消衛環部門）" };
const K2 = { id: 2, kind: "council_transcript", title: "乙", proposer: "王大同", event_date: "2026-10-01", case_number: "質詢答復譯文稿（警消衛環部門）" };
const K3 = { id: 3, kind: "council_transcript", title: "丙", proposer: "王大同、陳志明", event_date: "2026-11-01", case_number: "質詢答復譯文稿（警消衛環部門）" };
const K4 = { id: 4, kind: "council_transcript", title: "丁", proposer: "林小華", event_date: "2026-11-05", case_number: "質詢答復譯文稿（市政總質詢）" };
const records = [K1, K2, K3, K4];
const q1 = "高雄市議會哪幾位議員每次警消衛環業務質詢都會發言？";
const q2 = "高雄市議會哪些議員連續多次發言？";
const expected1 = { text: "本頁 3 個質詢日（2026-09-01 至 2026-11-01）每次都列名的議員：王大同；本站只收目錄資料，發言與答復內容請開官方原文查閱。", record_ids: [1, 2, 3] };
const expected2 = { text: "本頁 4 個質詢日（2026-09-01 至 2026-11-05）沒有議員每次都列名，列名日期最多的是王大同（3 個日期）、林小華（2 個日期）、陳志明（1 個日期）；本站只收目錄資料，發言與答復內容請開官方原文查閱。", record_ids: [1, 2, 3, 4] };

test("catalog every-meeting lead lists councilors on every day or the top three", () => {
  assert.deepEqual(catalogEveryMeetingLeadSentence(records, q1), expected1);
  assert.deepEqual(catalogEveryMeetingLeadSentence(records, q2), expected2);
});

test("catalog every-meeting lead never contains record titles", () => {
  for (const lead of [catalogEveryMeetingLeadSentence(records, q1), catalogEveryMeetingLeadSentence(records, q2)]) {
    for (const title of ["甲", "乙", "丙", "丁"]) assert.ok(!lead.text.includes(title));
  }
});

test("unrelated questions and ineligible records have no lead", () => {
  const withQa = [...records, { id: 9, kind: "council_qa", title: "x", proposer: "王大同", event_date: "2026-12-01" }];
  assert.equal(catalogEveryMeetingLeadSentence(withQa, q1), null);
  assert.equal(catalogEveryMeetingLeadSentence([K1], q1), null);
  assert.equal(catalogEveryMeetingLeadSentence(records, "高雄市議會有哪些議員發言？"), null);
  assert.equal(catalogEveryMeetingLeadSentence(records, "警消衛環每次質詢都問什麼？"), null);
  assert.equal(catalogEveryMeetingLeadSentence(records, "哪些議員每次都提議案？"), null);
  assert.equal(catalogEveryMeetingLeadSentence(records, null), null);
});

test("apply replaces generic lead or prepends and preserves nonmatches", () => {
  const sentences = [{ text: "相關紀錄包括「甲」。", record_ids: [1] }, { text: "其他", record_ids: [1] }];
  const result = applyCatalogEveryMeetingLead(sentences, records, q1);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], expected1);
  assert.deepEqual(result[1], sentences[1]);
  assert.equal(applyCatalogEveryMeetingLead([{ text: "其他內容。", record_ids: [1] }], records, q1).length, 2);
  assert.strictEqual(applyCatalogEveryMeetingLead(sentences, records, "高雄市議會有哪些議員發言？"), sentences);
  assert.equal(applyCatalogEveryMeetingLead(null, records, q1), null);
  assert.equal(applyCatalogEveryMeetingLead(undefined, records, q1), undefined);
});

test("national ask applies the catalog every-meeting lead", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("applyCatalogEveryMeetingLead(answer.sentences, result.records, question)"));
});
