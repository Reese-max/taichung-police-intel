import { test } from "node:test";
import assert from "node:assert/strict";
import { councilTopicLabels } from "../../../workers/query-gateway/src/national-topic-terms.js";
import { forecastLeadSentence, councilorHistoryTopicsSentence } from "../../../workers/query-gateway/src/national-forecast-lead.js";
import { councilQaTopicSentence } from "../../../workers/query-gateway/src/national-forecast.js";
import { applyCouncilPool } from "../../../workers/query-gateway/src/national-council-pool.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "王小明", title: "王小明議員問警察局：詐欺案件破獲率", event_date: "2026-03-01" },
  { id: 2, kind: "council_qa", proposer: "李大華", title: "李大華議員問警察局：詐騙與詐欺車手查緝", event_date: "2026-04-01" },
  { id: 3, kind: "council_qa", proposer: "陳美麗", title: "陳美麗議員問警察局：打詐宣導成效", event_date: "2026-05-01" },
  { id: 4, kind: "council_qa", proposer: "陳美麗", title: "陳美麗議員問警察局：路口違規停車取締", event_date: "2026-05-02" },
  { id: 5, kind: "council_qa", proposer: "李大華", title: "李大華議員問警察局：違停檢舉處理", event_date: "2026-05-03" },
  { id: 6, kind: "council_qa", proposer: "李大華", title: "李大華議員問警察局：學校周邊違停", event_date: "2026-05-04" },
  { id: 7, kind: "council_qa", proposer: "王小明", title: "王小明議員問警察局：酒測臨檢地點", event_date: "2026-05-05" },
];

test("forecast lead merges synonyms and counts once per label per title", () => {
  const lead = forecastLeadSentence(records, "臺中市議會下個會期最可能被追問的三個警政議題是什麼？");
  assert.equal(lead.text, "依過去質詢次數推估，最可能再被問的警政議題是詐騙（3 筆）、違停（3 筆）、酒駕（1 筆）。");
  assert.deepEqual(lead.record_ids, [1, 2, 3, 4, 5, 6, 7]);
  assert.ok(lead.source_text.includes("違停（3 筆，最近 2026-05-04"));
});

test("forecast lead scoped to a councilor ranks merged labels", () => {
  const lead = forecastLeadSentence(records, "下次李大華議員可能會問警察局什麼？");
  assert.equal(lead.text, "依過去質詢次數推估，李大華議員最可能再問違停（2 筆）、詐騙（1 筆）、檢舉（1 筆）。");
  assert.deepEqual(lead.record_ids, [2, 5, 6]);
});

test("council_qa topic sentence ranks labels and drops generic words", () => {
  const result = councilQaTopicSentence(records);
  assert.ok(result.text.startsWith(
    "依本頁質詢問答排序，議員較常問警察局的警政詞：詐騙 3 筆（最近 2026-05-01）、違停 3 筆（最近 2026-05-04）、酒駕 1 筆（最近 2026-05-05）等 4 個詞。"
  ));
});

test("council_qa topic sentence is null when only generic words appear", () => {
  assert.equal(councilQaTopicSentence([
    { id: 1, kind: "council_qa", proposer: "王小明", title: "王小明議員問警察局：警察與員警人事", event_date: "2026-01-01" },
  ]), null);
});

test("councilor history topics sentence counts merged labels", () => {
  const result = councilorHistoryTopicsSentence(records, "陳美麗議員問過警察局哪些事？");
  assert.equal(result.text, "陳美麗議員這 2 筆質詢紀錄中最常出現的警政議題是「詐騙」1 筆、「違停」1 筆。");
});

test("councilTopicLabels maps terms to labels", () => {
  assert.deepEqual(councilTopicLabels("交通事故"), ["交通事故"]);
  assert.deepEqual(councilTopicLabels("交通執法"), ["交通"]);
  assert.deepEqual(councilTopicLabels(null), []);
});

test("pool citations find records behind a merged label", () => {
  const pool = [
    ...Array.from({ length: 35 }, (_, i) => ({
      id: i + 1, kind: "council_qa", proposer: "王小明",
      title: "王小明議員問警察局：詐欺車手", event_date: "2026-05-01",
    })),
    ...Array.from({ length: 30 }, (_, i) => ({
      id: i + 101, kind: "council_qa", proposer: "王小明",
      title: "王小明議員問警察局：違規停車取締", event_date: "2026-05-02",
    })),
  ];
  const { sentences } = applyCouncilPool([], [], pool, "臺中市議會下個會期最可能被追問的警政議題是什麼？", { more: false });
  const lead = sentences[0];
  assert.ok(lead.text.includes("詐騙（35 筆）"));
  assert.ok(lead.text.includes("違停（30 筆）"));
  assert.ok(lead.record_ids.some(id => id >= 1 && id <= 35));
  assert.ok(lead.record_ids.some(id => id >= 101 && id <= 130));
});
