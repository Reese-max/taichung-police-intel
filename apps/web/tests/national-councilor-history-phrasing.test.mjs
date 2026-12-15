import { test } from "node:test";
import assert from "node:assert/strict";
import { councilorHistoryLeadSentence } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "陳雅倫", event_date: "2026-03-10", title: "詐騙車手查緝成效" },
  { id: 2, kind: "council_qa", proposer: "陳雅倫議員", event_date: "2026-09-15", title: "路口監視器增設" },
  { id: 3, kind: "council_qa", proposer: "黃婉如", event_date: "2026-10-01", title: "酒駕取締" },
  { id: 4, kind: "council_qa", proposer: "陳雅倫", event_date: "2026-06-20", title: "交通違規檢舉" },
  { id: 5, kind: "council_qa", proposer: "陳雅倫", event_date: "2026-01-05", title: "警力不足" },
];
const lead = {
  text: "陳雅倫議員在本頁有 4 筆質詢紀錄（2026-01-05 至 2026-09-15），最近問的是：2026-09-15「路口監視器增設」、2026-06-20「交通違規檢舉」、2026-03-10「詐騙車手查緝成效」。",
  record_ids: [2, 4, 1, 5],
};

test("common phrasings for a councilor's police interpellation history produce the lead", () => {
  for (const q of [
    "陳雅倫議員質詢警察局哪些議題？",
    "陳雅倫議員關心哪些警政議題？",
    "陳雅倫議員曾經問警察局什麼？",
    "陳雅倫議員都問些什麼？",
  ]) {
    assert.deepEqual(councilorHistoryLeadSentence(records, q), lead);
  }
});

test("forecast, police-answer, nameless, and non-history questions still return null", () => {
  for (const q of [
    "陳雅倫議員可能會問什麼？",
    "陳雅倫議員質詢警察局哪些議題，警察局怎麼答？",
    "議員關心哪些警政議題？",
    "陳雅倫議員是哪個選區？",
  ]) {
    assert.equal(councilorHistoryLeadSentence(records, q), null);
  }
});
