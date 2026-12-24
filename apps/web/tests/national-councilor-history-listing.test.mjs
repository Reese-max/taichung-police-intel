import { test } from "node:test";
import assert from "node:assert/strict";
import { councilorHistoryLeadSentence, applyCouncilorHistoryLead, councilorHistoryTopicsSentence } from "../../../workers/query-gateway/src/national-forecast-lead.js";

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

test("plain listing requests for a named councilor get the history lead", () => {
  for (const q of ["陳雅倫議員的質詢紀錄", "陳雅倫議員質詢內容", "列出陳雅倫議員的質詢", "整理陳雅倫議員的質詢", "陳雅倫議員問過警察局的事"]) {
    assert.deepEqual(councilorHistoryLeadSentence(records, q), lead, q);
  }
});

test("counts, yes/no, answers, earliest/latest, forecast and unnamed questions stay with other leads", () => {
  for (const q of [
    "陳雅倫議員的質詢紀錄有幾筆？",
    "陳雅倫議員有沒有質詢紀錄？",
    "列出陳雅倫議員質詢後警察局的答復",
    "陳雅倫議員最早的質詢紀錄",
    "陳雅倫議員最近一次的質詢紀錄",
    "陳雅倫議員下次可能的質詢內容",
    "列出議員的質詢紀錄",
  ]) {
    assert.equal(councilorHistoryLeadSentence(records, q), null, q);
  }
});

test("listing lead replaces the generic opening sentence", () => {
  const tail = { text: "其他", record_ids: [3] };
  const sentences = [{ text: "本頁有 5 筆議會質詢問答。", record_ids: [1, 2, 3, 4, 5] }, tail];
  assert.deepEqual(applyCouncilorHistoryLead(sentences, records, "陳雅倫議員的質詢紀錄"), [lead, tail]);
});

test("topics sentence follows the listing lead", () => {
  assert.notEqual(councilorHistoryTopicsSentence(records, "陳雅倫議員的質詢紀錄"), null);
});
