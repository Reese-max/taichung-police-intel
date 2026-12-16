import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { catalogForecastLeadSentence, applyCatalogForecastLead } from "../../../workers/query-gateway/src/national-catalog-councilor-lead.js";

const K1 = { id: 1, kind: "council_transcript", title: "甲", proposer: "王大同、林小華", event_date: "2026-10-20", case_number: "質詢答復譯文稿（警消衛環部門）" };
const K2 = { id: 2, kind: "council_transcript", title: "乙", proposer: "林小華、陳志明", event_date: "2026-10-20", case_number: "質詢答復譯文稿（警消衛環部門）" };
const K3 = { id: 3, kind: "council_transcript", title: "丙", proposer: "林小華", event_date: "2026-11-02", case_number: "質詢答復譯文稿（市政總質詢）" };
const K4 = { id: 4, kind: "council_transcript", title: "丁", proposer: "張美玲", event_date: "2026-11-05", case_number: "質詢答復譯文稿（市政總質詢）" };
const records = [K1, K2, K3, K4];
const q1 = "高雄市議會下次可能會問警察局什麼？";
const expected1 = { text: "依本頁 4 筆議會目錄紀錄（3 個質詢日，最近 2026-11-05），目錄只有日期、場次與列名議員，沒有質詢題目，無法依議題預測可能被問什麼；依列名日期次數，較常發言的議員是林小華（2 個日期，最近 2026-11-02）、張美玲（1 個日期，最近 2026-11-05）、王大同（1 個日期，最近 2026-10-20）；質詢內容請開官方原文查閱。", record_ids: [1, 2, 3, 4] };

test("catalog forecast lead says no topic forecast and lists most-listed councilors", () => {
  assert.deepEqual(catalogForecastLeadSentence(records, q1), expected1);
  for (const title of ["甲", "乙", "丙", "丁"]) assert.ok(!expected1.text.includes(title));
});

test("catalog forecast lead narrows to the asked meeting type", () => {
  assert.deepEqual(catalogForecastLeadSentence(records, "高雄市議會下次市政總質詢可能被問什麼？"), {
    text: "依本頁場次含「總質詢」的 2 筆議會目錄紀錄（2 個質詢日，最近 2026-11-05），目錄只有日期、場次與列名議員，沒有質詢題目，無法依議題預測可能被問什麼；依列名日期次數，較常發言的議員是張美玲（1 個日期，最近 2026-11-05）、林小華（1 個日期，最近 2026-11-02）；質詢內容請開官方原文查閱。",
    record_ids: [3, 4],
  });
});

test("catalog forecast lead handles records without dates", () => {
  const undated = records.map(record => ({ ...record, event_date: null }));
  assert.deepEqual(catalogForecastLeadSentence(undated, q1), {
    text: "依本頁 4 筆議會目錄紀錄（都沒有標示日期），目錄只有日期、場次與列名議員，沒有質詢題目，無法依議題預測可能被問什麼；依列名日期次數，較常發言的議員是林小華（3 筆，日期未標示）、王大同（1 筆，日期未標示）、陳志明（1 筆，日期未標示）；質詢內容請開官方原文查閱。",
    record_ids: [1, 2, 3],
  });
});

test("non-forecast questions and ineligible records have no catalog forecast lead", () => {
  assert.equal(catalogForecastLeadSentence(records, "高雄市議會哪些議員下次可能會問警察局什麼？"), null);
  assert.equal(catalogForecastLeadSentence(records, "林小華議員下次可能會問什麼？"), null);
  assert.equal(catalogForecastLeadSentence(records, "高雄市議會下次可能被問哪些議案？"), null);
  assert.equal(catalogForecastLeadSentence(records, "高雄市議會最近開了什麼會？"), null);
  assert.equal(catalogForecastLeadSentence(records, "下次可能被問的事警察局怎麼答？"), null);
  const withQa = [...records, { id: 9, kind: "council_qa", proposer: "林小華", title: "x" }];
  assert.equal(catalogForecastLeadSentence(withQa, q1), null);
  const withWritten = [...records, { id: 9, kind: "council_written_interpellation", proposer: "林小華", title: "x" }];
  assert.equal(catalogForecastLeadSentence(withWritten, q1), null);
  assert.equal(catalogForecastLeadSentence(records, null), null);
  assert.equal(catalogForecastLeadSentence(null, q1), null);
});

test("apply replaces a generic lead but preserves other leads", () => {
  const sentences = [{ text: "相關紀錄包括「甲」。", record_ids: [1] }, { text: "其他", record_ids: [1] }];
  const result = applyCatalogForecastLead(sentences, records, q1);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], expected1);
  assert.deepEqual(result[1], sentences[1]);
  const latest = [{ text: "最近一次是 2026-11-05。", record_ids: [4] }];
  assert.equal(applyCatalogForecastLead(latest, records, q1), latest);
  const other = [{ text: "相關紀錄包括「甲」。", record_ids: [1] }];
  assert.equal(applyCatalogForecastLead(other, records, "高雄市議會有哪些議員發言？"), other);
});

test("national ask applies the catalog forecast lead", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("applyCatalogForecastLead(answer.sentences, result.records, question)"));
});
