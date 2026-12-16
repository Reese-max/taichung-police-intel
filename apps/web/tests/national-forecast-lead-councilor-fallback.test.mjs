import { test } from "node:test";
import assert from "node:assert/strict";
import { forecastLeadSentence } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const A = { id: 1, kind: "council_qa", proposer: "王小明議員", title: "詐騙案件質詢警察局" };
const B = { id: 2, kind: "council_qa", proposer: "李大華", title: "詐騙車手與酒駕" };
const C = { id: 3, kind: "council_qa", proposer: "王小明", title: "酒駕取締" };
const D = { id: 4, kind: "bill", title: "詐騙防制自治條例" };
const E = { id: 5, kind: "council_qa", proposer: "陳美麗", title: "警察局預算" };

const FALLBACK_TEXT = "依過去質詢次數推估，最可能再被問的警政議題是詐騙（2 筆）、酒駕（2 筆）；陳美麗議員在本頁的 1 筆質詢標題沒有可計數的警政詞，以上改計全部議員。";
const QUESTION = "下次陳美麗議員可能會問警察局什麼？";

test("named councilor with no counted term says it fell back to all councilors", () => {
  const lead = forecastLeadSentence([A, B, C, D, E], QUESTION);
  assert.deepEqual(lead, { text: FALLBACK_TEXT, record_ids: [1, 2, 3, 5] });
});

test("fallback keeps the dated basis in source_text", () => {
  const dated = [
    { ...A, event_date: "2026-03-01" },
    { ...B, event_date: "2026-04-02" },
    { ...C, event_date: "2026-05-03" },
    D,
    { ...E, event_date: "2026-06-01" },
  ];
  const lead = forecastLeadSentence(dated, QUESTION);
  assert.equal(lead.text, FALLBACK_TEXT);
  assert.equal(lead.source_text, "依過去質詢次數推估，最可能再被問的警政議題是詐騙（2 筆，最近 2026-04-02「詐騙車手與酒駕」）、酒駕（2 筆，最近 2026-05-03「酒駕取締」）；陳美麗議員在本頁的 1 筆質詢標題沒有可計數的警政詞，以上改計全部議員。");
  assert.deepEqual(lead.record_ids, [1, 2, 3, 5]);
});

test("fallback counts every scoped record without a counted term", () => {
  const F = { id: 6, kind: "council_qa", proposer: "陳美麗", title: "分局廳舍" };
  const lead = forecastLeadSentence([A, B, C, D, E, F], QUESTION);
  assert.ok(lead.text.includes("陳美麗議員在本頁的 2 筆質詢標題"));
  assert.deepEqual(lead.record_ids.slice(-2), [5, 6]);
});

test("written interpellation fallback uses the 書面質詢 wording", () => {
  const written = [
    { id: 21, kind: "council_written_interpellation", proposer: "王小明", title: "詐騙案件質詢警察局" },
    { id: 22, kind: "council_written_interpellation", proposer: "陳美麗", title: "警察局預算" },
  ];
  const lead = forecastLeadSentence(written, QUESTION);
  assert.equal(lead.text, "依過去書面質詢次數推估，最可能再被問的警政議題是詐騙（1 筆）；陳美麗議員在本頁的 1 筆書面質詢標題沒有可計數的警政詞，以上改計全部議員。");
  assert.deepEqual(lead.record_ids, [21, 22]);
});

test("paths without a fallback stay unchanged", () => {
  const lead = forecastLeadSentence([A, B, C, D], "下次王小明議員可能會問警察局什麼？");
  assert.deepEqual(lead, {
    text: "依過去質詢次數推估，王小明議員最可能再問詐騙（1 筆）、酒駕（1 筆）。",
    record_ids: [1, 3],
  });
  const generic = forecastLeadSentence([A, B, C, D], "下個會期最可能被追問的警政議題是什麼？");
  assert.ok(!generic.text.includes("改計全部議員"));
});
