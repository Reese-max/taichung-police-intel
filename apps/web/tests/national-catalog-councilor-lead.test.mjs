import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { catalogCouncilorLeadSentence, applyCatalogCouncilorLead } from "../../../workers/query-gateway/src/national-catalog-councilor-lead.js";

const K1 = { id: 1, kind: "council_transcript", title: "甲", proposer: "王大同、林小華", event_date: "2026-10-20", case_number: "質詢答復譯文稿（警消衛環部門）" };
const K2 = { id: 2, kind: "council_transcript", title: "乙", proposer: "林小華、陳志明", event_date: "2026-10-20", case_number: "質詢答復譯文稿（警消衛環部門）" };
const K3 = { id: 3, kind: "council_transcript", title: "丙", proposer: "林小華", event_date: "2026-11-02", case_number: "質詢答復譯文稿（市政總質詢）" };
const K4 = { id: 4, kind: "council_transcript", title: "丁", proposer: "張美玲", event_date: "2026-11-05", case_number: "質詢答復譯文稿（市政總質詢）" };
const records = [K1, K2, K3, K4];
const q1 = "高雄市議會林小華議員問過警察局哪些事？";
const expected1 = { text: "林小華議員在本頁 3 筆議會目錄紀錄列名，共 2 個質詢日（2026-10-20 至 2026-11-02），最近一次是 2026-11-02，場次：質詢答復譯文稿（市政總質詢）；本站只收目錄資料，質詢與答復內容請開官方原文查閱。", record_ids: [3, 1, 2] };

test("catalog councilor lead counts the named councilor's days and latest meeting", () => {
  assert.deepEqual(catalogCouncilorLeadSentence(records, q1), expected1);
  for (const title of ["甲", "乙", "丙", "丁"]) assert.ok(!expected1.text.includes(title));
  assert.deepEqual(catalogCouncilorLeadSentence(records, "王大同議員質詢過什麼？"), {
    text: "王大同議員在本頁 1 筆議會目錄紀錄列名，共 1 個質詢日（2026-10-20），最近一次是 2026-10-20，場次：質詢答復譯文稿（警消衛環部門）；本站只收目錄資料，質詢與答復內容請開官方原文查閱。",
    record_ids: [1],
  });
});

test("catalog councilor lead handles records without dates", () => {
  const undated = records.map(record => ({ ...record, event_date: null }));
  assert.deepEqual(catalogCouncilorLeadSentence(undated, q1), {
    text: "林小華議員在本頁 3 筆議會目錄紀錄列名，紀錄都沒有標示日期；本站只收目錄資料，質詢與答復內容請開官方原文查閱。",
    record_ids: [1, 2, 3],
  });
});

test("unrelated questions and ineligible records have no councilor lead", () => {
  assert.equal(catalogCouncilorLeadSentence(records, "高雄市議會有哪些議員發言？"), null);
  assert.equal(catalogCouncilorLeadSentence(records, "林小華議員提過哪些議案？"), null);
  const withQa = [...records, { id: 9, kind: "council_qa", proposer: "林小華", title: "x" }];
  assert.equal(catalogCouncilorLeadSentence(withQa, q1), null);
  const withWritten = [...records, { id: 9, kind: "council_written_interpellation", proposer: "林小華", title: "x" }];
  assert.equal(catalogCouncilorLeadSentence(withWritten, q1), null);
  assert.equal(catalogCouncilorLeadSentence(records, null), null);
  assert.equal(catalogCouncilorLeadSentence(null, q1), null);
});

test("apply replaces a generic lead but preserves nonmatching sentences", () => {
  const sentences = [{ text: "相關紀錄包括「甲」。", record_ids: [1] }, { text: "其他", record_ids: [1] }];
  const result = applyCatalogCouncilorLead(sentences, records, q1);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], expected1);
  assert.deepEqual(result[1], sentences[1]);
  const latestLead = [{ text: "最近一次是 2026-11-05，場次：質詢答復譯文稿（市政總質詢）", record_ids: [4] }, { text: "其他", record_ids: [1] }];
  assert.deepEqual(applyCatalogCouncilorLead(latestLead, records, q1)[0], expected1);
  const other = [{ text: "其他內容。", record_ids: [1] }];
  assert.strictEqual(applyCatalogCouncilorLead(other, records, q1), other);
  assert.strictEqual(applyCatalogCouncilorLead(sentences, records, "高雄市議會有哪些議員發言？"), sentences);
  assert.equal(applyCatalogCouncilorLead(null, records, q1), null);
  assert.equal(applyCatalogCouncilorLead(undefined, records, q1), undefined);
});

test("national ask applies the catalog councilor lead after the every-meeting lead", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  const councilor = source.indexOf("applyCatalogCouncilorLead(answer.sentences, result.records, question)");
  const everyMeeting = source.indexOf("applyCatalogEveryMeetingLead(answer.sentences, result.records, question)");
  assert.ok(councilor !== -1 && everyMeeting !== -1 && councilor > everyMeeting);
});
