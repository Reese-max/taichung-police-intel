import { test } from "node:test";
import assert from "node:assert/strict";
import { forecastLeadSentence, applyForecastLead } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const W1 = { id: 21, kind: "council_written_interpellation", proposer: "王小明", title: "詐騙車手查緝", event_date: "2026-03-01" };
const W2 = { id: 22, kind: "council_written_interpellation", proposer: "李大華", title: "詐騙集團與酒駕", event_date: "2026-05-02" };
const W3 = { id: 23, kind: "council_written_interpellation", proposer: "王小明", title: "酒駕取締" };
const records = [W1, W2, W3];
const q = "下個會期可能會被問什麼警政議題？";

test("written-only page ranks topics from written interpellations", () => {
  const lead = forecastLeadSentence(records, q);
  assert.equal(lead.text, "依過去書面質詢次數推估，最可能再被問的警政議題是詐騙（2 筆）、酒駕（2 筆）。");
  assert.deepEqual(lead.record_ids, [21, 22, 23]);
  assert.ok(lead.source_text.includes("最近 2026-05-02「詐騙集團與酒駕」"));
});

test("a councilor named in the question scopes the written ranking", () => {
  const lead = forecastLeadSentence(records, "下次王小明議員可能會問警察局什麼？");
  assert.equal(lead.text, "依過去書面質詢次數推估，王小明議員最可能再問詐騙（1 筆）、酒駕（1 筆）。");
  assert.deepEqual(lead.record_ids, [21, 23]);
});

test("council_qa records take precedence and keep the original wording", () => {
  const qa = { id: 1, kind: "council_qa", proposer: "陳美麗", title: "監視器增設" };
  const lead = forecastLeadSentence([qa, W1, W2, W3], q);
  assert.ok(lead.text.startsWith("依過去質詢次數推估，"));
  assert.deepEqual(lead.record_ids, [1]);
});

test("applyForecastLead replaces the generic written-interpellation summary", () => {
  const sentences = [
    { text: "本頁有 3 筆議員書面質詢，最近一筆是 2026-05-02。", record_ids: [21, 22, 23] },
    { text: "其他", record_ids: [21] },
  ];
  const result = applyForecastLead(sentences, records, q);
  assert.equal(result.length, 2);
  assert.ok(result[0].text.startsWith("依過去書面質詢次數推估"));
  assert.deepEqual(result[1], { text: "其他", record_ids: [21] });
});

test("non-forecast question returns null on written records", () => {
  assert.equal(forecastLeadSentence(records, "哪些議員問過詐騙？"), null);
});
