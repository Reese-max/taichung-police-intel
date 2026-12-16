import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { forecastLeadSentence, applyForecastLead } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const A = { id: 1, kind: "council_qa", proposer: "王小明議員", title: "詐騙案件質詢警察局" };
const B = { id: 2, kind: "council_qa", proposer: "李大華", title: "詐騙車手與酒駕" };
const C = { id: 3, kind: "council_qa", proposer: "王小明", title: "酒駕取締" };
const D = { id: 4, kind: "bill", title: "詐騙防制自治條例" };
const records = [A, B, C, D];

test("forecast question opens with the most-asked police topics", () => {
  const sentences = [
    { text: "本頁有 3 筆議會質詢問答。", record_ids: [1, 2, 3] },
    { text: "其他", record_ids: [1] },
  ];
  const result = applyForecastLead(sentences, records, "下個會期最可能被追問的警政議題是什麼？");
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], {
    text: "依過去質詢次數推估，最可能再被問的警政議題是詐騙（2 筆）、酒駕（2 筆）。",
    record_ids: [1, 2, 3],
  });
  assert.deepEqual(result[1], { text: "其他", record_ids: [1] });
  assert.ok(Array.from(result[0].text).length <= 80);
});

test("a councilor named in the question scopes the ranking to their records", () => {
  const lead = forecastLeadSentence(records, "下次王小明議員可能會問警察局什麼？");
  assert.deepEqual(lead, {
    text: "依過去質詢次數推估，王小明議員最可能再問詐騙（1 筆）、酒駕（1 筆）。",
    record_ids: [1, 3],
  });
});

test("a named councilor with no counted term falls back to the unscoped text", () => {
  const E = { id: 5, kind: "council_qa", proposer: "陳美麗", title: "警察局預算" };
  const lead = forecastLeadSentence([A, B, C, D, E], "下次陳美麗議員可能會問警察局什麼？");
  assert.equal(lead.text, "依過去質詢次數推估，最可能再被問的警政議題是詐騙（2 筆）、酒駕（2 筆）；陳美麗議員在本頁的 1 筆質詢標題沒有可計數的警政詞，以上改計全部議員。");
  assert.deepEqual(lead.record_ids, [1, 2, 3, 5]);
});

test("the lead is prepended when the first sentence is not the generic summary", () => {
  const sentences = [{ text: "其他內容。", record_ids: [1] }];
  const result = applyForecastLead(sentences, records, "下個會期最可能被追問的警政議題是什麼？");
  assert.equal(result.length, sentences.length + 1);
  assert.equal(result[0].text, "依過去質詢次數推估，最可能再被問的警政議題是詐騙（2 筆）、酒駕（2 筆）。");
  assert.deepEqual(result.slice(1), sentences);
});

test("non-forecast or unanswerable input returns the same array reference", () => {
  const sentences = [{ text: "本頁有 3 筆議會質詢問答。", record_ids: [1, 2, 3] }];
  assert.equal(applyForecastLead(sentences, records, "哪些議員問過詐騙？"), sentences);
  assert.equal(applyForecastLead(sentences, records, "下次可能會問什麼？警察局怎麼答？"), sentences);
  assert.equal(applyForecastLead(sentences, [D], "下個會期最可能被追問的警政議題是什麼？"), sentences);
  const noTerm = [{ id: 9, kind: "council_qa", proposer: "王小明", title: "警察局預算" }];
  assert.equal(applyForecastLead(sentences, noTerm, "下個會期最可能被追問的警政議題是什麼？"), sentences);
  for (const value of [null, undefined, "not an array", 3]) {
    assert.equal(applyForecastLead(value, records, "下個會期最可能被追問的警政議題是什麼？"), value);
  }
});

test("the generic term 警察 is never counted", () => {
  const titled = [
    { id: 10, kind: "council_qa", proposer: "王小明", title: "警察局勤務" },
    { id: 11, kind: "council_qa", proposer: "李大華", title: "警察局詐騙防治" },
  ];
  const lead = forecastLeadSentence(titled, "下個會期最可能被追問的警政議題是什麼？");
  assert.ok(lead !== null);
  assert.ok(!lead.text.includes("警察（"));
});

test("national ask applies the forecast lead after the generic lead", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("applyForecastLead(answer.sentences, result.records, question)"));
});
