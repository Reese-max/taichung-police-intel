import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { catalogCouncilorRankLeadSentence, applyCatalogCouncilorRankLead } from "../../../workers/query-gateway/src/national-catalog-councilor-lead.js";

const K1 = { id: 1, kind: "council_transcript", title: "甲", proposer: "王大同、林小華", event_date: "2026-10-20", case_number: "質詢答復譯文稿（警消衛環部門）" };
const K2 = { id: 2, kind: "council_transcript", title: "乙", proposer: "林小華、陳志明", event_date: "2026-10-20", case_number: "質詢答復譯文稿（警消衛環部門）" };
const K3 = { id: 3, kind: "council_transcript", title: "丙", proposer: "林小華", event_date: "2026-11-02", case_number: "質詢答復譯文稿（市政總質詢）" };
const K4 = { id: 4, kind: "council_transcript", title: "丁", proposer: "張美玲", event_date: "2026-11-05", case_number: "質詢答復譯文稿（市政總質詢）" };
const records = [K1, K2, K3, K4];
const q1 = "高雄市議會有哪些議員發言？";
const expected1 = { text: "依本頁 4 筆議會目錄紀錄（3 個質詢日），共 4 位議員列名，列名日期最多的是林小華（2 個日期，最近 2026-11-02）、張美玲（1 個日期，最近 2026-11-05）、王大同（1 個日期，最近 2026-10-20）、陳志明（1 個日期，最近 2026-10-20）；本站只收目錄資料，質詢與答復內容請開官方原文查閱。", record_ids: [1, 2, 3, 4] };

test("catalog councilor rank lead lists councilors with the most meeting dates", () => {
  assert.deepEqual(catalogCouncilorRankLeadSentence(records, q1), expected1);
  for (const title of ["甲", "乙", "丙", "丁"]) assert.ok(!expected1.text.includes(title));
});

test("catalog councilor rank lead narrows to the asked meeting type", () => {
  assert.deepEqual(catalogCouncilorRankLeadSentence(records, "高雄市議會市政總質詢有哪些議員發言？"), {
    text: "依本頁場次含「總質詢」的 2 筆議會目錄紀錄（2 個質詢日），共 2 位議員列名，列名日期最多的是張美玲（1 個日期，最近 2026-11-05）、林小華（1 個日期，最近 2026-11-02）；本站只收目錄資料，質詢與答復內容請開官方原文查閱。",
    record_ids: [3, 4],
  });
});

test("catalog councilor rank lead handles records without dates", () => {
  const undated = records.map(record => ({ ...record, event_date: null }));
  assert.deepEqual(catalogCouncilorRankLeadSentence(undated, q1), {
    text: "依本頁 4 筆議會目錄紀錄（都沒有標示日期），共 4 位議員列名，列名日期最多的是林小華（3 筆，日期未標示）、王大同（1 筆，日期未標示）、陳志明（1 筆，日期未標示）、張美玲（1 筆，日期未標示）；本站只收目錄資料，質詢與答復內容請開官方原文查閱。",
    record_ids: [1, 2, 3, 4],
  });
});

test("unrelated questions and ineligible records have no councilor rank lead", () => {
  assert.equal(catalogCouncilorRankLeadSentence(records, "高雄市議會最近開了什麼會？"), null);
  assert.equal(catalogCouncilorRankLeadSentence(records, "高雄市議會有哪些議員提過議案？"), null);
  assert.equal(catalogCouncilorRankLeadSentence(records, "林小華議員和哪些議員同場發言？"), null);
  const withQa = [...records, { id: 9, kind: "council_qa", proposer: "林小華", title: "x" }];
  assert.equal(catalogCouncilorRankLeadSentence(withQa, q1), null);
  const withWritten = [...records, { id: 9, kind: "council_written_interpellation", proposer: "林小華", title: "x" }];
  assert.equal(catalogCouncilorRankLeadSentence(withWritten, q1), null);
  assert.equal(catalogCouncilorRankLeadSentence(records, null), null);
  assert.equal(catalogCouncilorRankLeadSentence(null, q1), null);
  assert.equal(catalogCouncilorRankLeadSentence([{ id: 9, kind: "bill", proposer: "林小華", title: "x" }], q1), null);
});

test("apply replaces a generic lead but preserves dated leads", () => {
  const sentences = [{ text: "相關紀錄包括「甲」。", record_ids: [1] }, { text: "其他", record_ids: [1] }];
  const result = applyCatalogCouncilorRankLead(sentences, records, q1);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], expected1);
  assert.deepEqual(result[1], sentences[1]);
  const latest = [{ text: "最近一次是 2026-11-05，場次：質詢答復譯文稿（市政總質詢）", record_ids: [4] }];
  assert.strictEqual(applyCatalogCouncilorRankLead(latest, records, q1), latest);
  const every = [{ text: "本頁 3 個質詢日（2026-10-20 至 2026-11-05）沒有議員每次都列名", record_ids: [1] }];
  assert.strictEqual(applyCatalogCouncilorRankLead(every, records, q1), every);
  assert.equal(applyCatalogCouncilorRankLead(null, records, q1), null);
  assert.equal(applyCatalogCouncilorRankLead(undefined, records, q1), undefined);
});

test("national ask applies the councilor rank lead after the councilor lead", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  const rank = source.indexOf("applyCatalogCouncilorRankLead(answer.sentences, result.records, question)");
  const councilor = source.indexOf("applyCatalogCouncilorLead(answer.sentences, result.records, question)");
  assert.ok(rank !== -1 && councilor !== -1 && rank > councilor);
});
