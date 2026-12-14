import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { councilorHistoryLeadSentence, applyCouncilorHistoryLead } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "陳雅倫", event_date: "2026-03-10", title: "詐騙車手查緝成效" },
  { id: 2, kind: "council_qa", proposer: "陳雅倫議員", event_date: "2026-09-15", title: "路口監視器增設" },
  { id: 3, kind: "council_qa", proposer: "黃婉如", event_date: "2026-10-01", title: "酒駕取締" },
  { id: 4, kind: "council_qa", proposer: "陳雅倫", event_date: "2026-06-20", title: "交通違規檢舉" },
  { id: 5, kind: "council_qa", proposer: "陳雅倫", event_date: "2026-01-05", title: "警力不足" },
  { id: 6, kind: "ly_bill", proposer: "陳雅倫", event_date: "2026-11-01", title: "詐騙條例" },
];
const question = "桃園市議會陳雅倫議員在 2026 年問過警察局哪些事？";
const lead = {
  text: "陳雅倫議員在本頁有 4 筆質詢紀錄（2026-01-05 至 2026-09-15），最近問的是：2026-09-15「路口監視器增設」、2026-06-20「交通違規檢舉」、2026-03-10「詐騙車手查緝成效」。",
  record_ids: [2, 4, 1, 5],
};

test("named councilor history leads with latest topics and cites the date range", () => {
  assert.deepEqual(councilorHistoryLeadSentence(records, question), lead);
});

test("written interpellations preserve the full title in source text", () => {
  const result = councilorHistoryLeadSentence([{ id: 7, kind: "council_written_interpellation", proposer: "徐立信", event_date: "2026-05-01", title: "監".repeat(50) }], "臺北市議會徐立信議員對萬華分局提過什麼質詢？");
  assert.equal(result.text, `徐立信議員在本頁有 1 筆質詢紀錄（2026-05-01），最近問的是：2026-05-01「${"監".repeat(29)}…」。`);
  assert.ok(result.source_text.includes("監".repeat(50)));
  assert.ok(!result.source_text.includes("…"));
  assert.deepEqual(result.record_ids, [7]);
});

test("undated records have an explicit date label", () => {
  assert.deepEqual(councilorHistoryLeadSentence([{ id: 8, kind: "council_qa", proposer: "陳雅倫", title: "警察宿舍" }], question), {
    text: "陳雅倫議員在本頁有 1 筆質詢紀錄，最近問的是：日期未標示「警察宿舍」。", record_ids: [8],
  });
});

test("other intents and invalid inputs do not produce a history lead", () => {
  for (const q of ["桃園市議會議員在 2026 年問過警察局哪些事？", "陳雅倫議員最近一次質詢警察局問了哪些議題？", "陳雅倫議員問過哪些事，警察局怎麼答？", null]) {
    assert.equal(councilorHistoryLeadSentence(records, q), null);
  }
  assert.equal(councilorHistoryLeadSentence(null, question), null);
});

test("history lead replaces generic text or prepends and preserves unmatched inputs", () => {
  const tail = { text: "其他內容。", record_ids: [4] };
  const generic = [{ text: "本頁有 4 筆議會質詢問答。", record_ids: [1] }, tail];
  const other = [{ text: "共找到 4 筆" }, tail];
  assert.deepEqual(applyCouncilorHistoryLead(generic, records, question), [lead, tail]);
  assert.deepEqual(applyCouncilorHistoryLead(other, records, question), [lead, ...other]);
  assert.strictEqual(applyCouncilorHistoryLead(other, records, "其他問題"), other);
  assert.equal(applyCouncilorHistoryLead(null, records, question), null);
});

test("template answers apply the history lead", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("applyCouncilorHistoryLead(answer.sentences, result.records, question)"));
});
