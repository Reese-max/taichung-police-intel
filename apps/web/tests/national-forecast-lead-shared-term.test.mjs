import { test } from "node:test";
import assert from "node:assert/strict";
import { forecastLeadSentence } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const R1 = { id: 1, kind: "council_qa", proposer: "王小明", title: "酒駕累犯與毒駕", event_date: "2026-03-01" };
const R2 = { id: 2, kind: "council_qa", proposer: "李大華", title: "酒駕取締與交通事故", event_date: "2026-05-02" };
const R3 = { id: 3, kind: "council_qa", proposer: "王小明", title: "酒駕毒駕併查", event_date: "2026-06-03" };
const R4 = { id: 4, kind: "council_qa", proposer: "陳美麗", title: "酒駕肇事" };
const R5 = { id: 5, kind: "council_qa", proposer: "王小明", title: "酒駕與監視器", event_date: "2026-07-04" };

test("a term every title shares is noted, not ranked as the forecast", () => {
  assert.deepEqual(
    forecastLeadSentence([R1, R2, R3, R4], "下個會期最可能被追問的警政議題是什麼？"),
    {
      text: "依過去質詢次數推估，本頁 4 筆質詢標題都含「酒駕」；除此之外，最可能再被問的警政議題是毒駕（2 筆）、交通事故（1 筆）。",
      source_text: "依過去質詢次數推估，本頁 4 筆質詢標題都含「酒駕」；除此之外，最可能再被問的警政議題是毒駕（2 筆，最近 2026-06-03「酒駕毒駕併查」）、交通事故（1 筆，最近 2026-05-02「酒駕取締與交通事故」）。",
      record_ids: [1, 2, 3],
    });
});

test("a named councilor gets the shared-term wording scoped to their records", () => {
  assert.deepEqual(
    forecastLeadSentence([R1, R2, R3, R5], "下次王小明議員可能會問警察局什麼？"),
    {
      text: "依過去質詢次數推估，王小明議員本頁 3 筆質詢標題都含「酒駕」；除此之外，王小明議員最可能再問毒駕（2 筆）、監視器（1 筆）。",
      source_text: "依過去質詢次數推估，王小明議員本頁 3 筆質詢標題都含「酒駕」；除此之外，王小明議員最可能再問毒駕（2 筆，最近 2026-06-03「酒駕毒駕併查」）、監視器（1 筆，最近 2026-07-04「酒駕與監視器」）。",
      record_ids: [1, 3, 5],
    });
});

test("a written-only page uses the 書面質詢 shared-term wording", () => {
  const W1 = { id: 21, kind: "council_written_interpellation", proposer: "王小明", title: "詐騙車手查緝" };
  const W2 = { id: 22, kind: "council_written_interpellation", proposer: "李大華", title: "詐騙集團與監視器" };
  assert.deepEqual(
    forecastLeadSentence([W1, W2], "下個會期最可能被追問的警政議題是什麼？"),
    {
      text: "依過去書面質詢次數推估，本頁 2 筆書面質詢標題都含「詐騙」；除此之外，最可能再被問的警政議題是監視器（1 筆）。",
      record_ids: [22],
    });
});

test("every ranked term shared by every record keeps the old sentence", () => {
  assert.equal(
    forecastLeadSentence([R1, R3], "下次王小明議員可能會問警察局什麼？").text,
    "依過去質詢次數推估，王小明議員最可能再問毒駕（2 筆）、酒駕（2 筆）。");
});

test("a single record keeps the old sentence", () => {
  assert.equal(
    forecastLeadSentence([R1], "下個會期最可能被追問的警政議題是什麼？").text,
    "依過去質詢次數推估，最可能再被問的警政議題是毒駕（1 筆）、酒駕（1 筆）。");
});
