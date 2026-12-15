import { test } from "node:test";
import assert from "node:assert/strict";
import { forecastLeadSentence, applyForecastLead } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const q = "下個會期最可能被追問的警政議題是什麼？";
const A = { id: 1, kind: "council_qa", proposer: "王小明議員", title: "詐騙案件質詢警察局", event_date: "2026-03-01" };
const B = { id: 2, kind: "council_qa", proposer: "李大華", title: "詐騙車手", event_date: "2026-09-15T00:00:00" };
const C = { id: 3, kind: "council_qa", proposer: "王小明", title: "酒駕取締", event_date: null };
const D = { id: 4, kind: "council_qa", proposer: "陳美麗", title: "酒駕累犯", event_date: "2026-01-10" };
const records = [A, B, C, D];
const SOURCE_TEXT = "依過去質詢次數推估，最可能再被問的警政議題是詐騙（2 筆，最近 2026-09-15「詐騙車手」）、酒駕（2 筆，最近 2026-01-10「酒駕累犯」）。";

test("each shown topic names its newest dated question as the basis", () => {
  assert.deepEqual(forecastLeadSentence(records, q), {
    text: "依過去質詢次數推估，最可能再被問的警政議題是詐騙（2 筆）、酒駕（2 筆）。",
    source_text: SOURCE_TEXT,
    record_ids: [1, 2, 3, 4],
  });
});

test("a topic with no dated record keeps the count-only form in source_text", () => {
  const result = forecastLeadSentence([A, B, C, { ...D, event_date: null }], q);
  assert.equal(result.source_text,
    "依過去質詢次數推估，最可能再被問的警政議題是詐騙（2 筆，最近 2026-09-15「詐騙車手」）、酒駕（2 筆）。");
});

test("no dated record at all returns the old shape without a source_text key", () => {
  const undated = records.map(record => ({ ...record, event_date: null }));
  const result = forecastLeadSentence(undated, q);
  assert.deepEqual(result, {
    text: "依過去質詢次數推估，最可能再被問的警政議題是詐騙（2 筆）、酒駕（2 筆）。",
    record_ids: [1, 2, 3, 4],
  });
  assert.equal(Object.hasOwn(result, "source_text"), false);
});

test("a named councilor scopes the dated basis to their records", () => {
  assert.deepEqual(forecastLeadSentence(records, "下次王小明議員可能會問警察局什麼？"), {
    text: "依過去質詢次數推估，王小明議員最可能再問詐騙（1 筆）、酒駕（1 筆）。",
    source_text: "依過去質詢次數推估，王小明議員最可能再問詐騙（1 筆，最近 2026-03-01「詐騙案件質詢警察局」）、酒駕（1 筆）。",
    record_ids: [1, 3],
  });
});

test("quoted or overlong titles are cleaned and clipped at 59 chars", () => {
  const record = { id: 9, kind: "council_qa", proposer: "王小明", title: "詐騙「" + "案".repeat(70) + "」", event_date: "2026-02-02" };
  const result = forecastLeadSentence([record], q);
  assert.ok(result.source_text.includes(`最近 2026-02-02「詐騙 ${"案".repeat(56)}…」`));
  assert.equal(result.source_text.split("「").length - 1, 1);
});

test("records sharing the newest date keep the first one in pool order", () => {
  const tied = [{ ...A, event_date: "2026-09-15" }, B, C, D];
  const result = forecastLeadSentence(tied, q);
  assert.ok(result.source_text.includes("詐騙（2 筆，最近 2026-09-15「詐騙案件質詢警察局」）"));
});

test("applyForecastLead keeps source_text on the lead it returns", () => {
  const result = applyForecastLead([{ text: "本頁有 4 筆議會質詢問答。", record_ids: [1, 2, 3, 4] }], records, q);
  assert.equal(result[0].source_text, SOURCE_TEXT);
});
