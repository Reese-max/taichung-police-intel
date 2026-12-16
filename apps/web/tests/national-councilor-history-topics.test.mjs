import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { councilorHistoryLeadSentence, councilorHistoryTopicsSentence, applyCouncilorHistoryTopics } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "陳雅倫", event_date: "2026-03-10", title: "詐騙車手查緝成效" },
  { id: 2, kind: "council_qa", proposer: "陳雅倫議員", event_date: "2026-09-15", title: "路口監視器增設" },
  { id: 3, kind: "council_qa", proposer: "黃婉如", event_date: "2026-10-01", title: "酒駕取締" },
  { id: 4, kind: "council_qa", proposer: "陳雅倫", event_date: "2026-06-20", title: "假投資詐騙防制" },
  { id: 5, kind: "council_qa", proposer: "陳雅倫", event_date: "2026-01-05", title: "警力不足" },
  { id: 6, kind: "ly_bill", proposer: "陳雅倫", event_date: "2026-11-01", title: "詐騙條例" },
];
const question = "桃園市議會陳雅倫議員在 2026 年問過警察局哪些事？";
const topics = {
  text: "陳雅倫議員這 4 筆質詢紀錄中最常出現的警政議題是「詐騙」2 筆、「警力」1 筆、「監視器」1 筆。",
  record_ids: [1, 2, 4, 5],
};

test("named councilor history lists the most-asked police topics", () => {
  assert.deepEqual(councilorHistoryTopicsSentence(records, question), topics);
});

test("topics sentence returns null without a named councilor, police terms, or valid inputs", () => {
  for (const q of ["桃園市議會議員在 2026 年問過警察局哪些事？", "陳雅倫議員問過哪些事，警察局怎麼答？", null]) {
    assert.equal(councilorHistoryTopicsSentence(records, q), null);
  }
  assert.equal(councilorHistoryTopicsSentence(null, question), null);
  assert.equal(councilorHistoryTopicsSentence([{ id: 9, kind: "council_qa", proposer: "陳雅倫", event_date: "2026-02-02", title: "市政建設" }], question), null);
});

test("topics insert after the history lead and unmatched inputs pass through", () => {
  const lead = councilorHistoryLeadSentence(records, question);
  const tail = { text: "其他內容。", record_ids: [5] };
  const other = [{ text: "共找到 4 筆" }, tail];
  assert.deepEqual(applyCouncilorHistoryTopics([lead, tail], records, question), [lead, topics, tail]);
  assert.strictEqual(applyCouncilorHistoryTopics(other, records, question), other);
  assert.equal(applyCouncilorHistoryTopics(null, records, question), null);
});

test("template answers apply the topics sentence after the history lead", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  const topicsIndex = source.indexOf("applyCouncilorHistoryTopics(answer.sentences, result.records, question)");
  const leadIndex = source.indexOf("applyCouncilorHistoryLead(answer.sentences, result.records, question)");
  assert.ok(topicsIndex > -1);
  assert.ok(leadIndex > -1);
  assert.ok(topicsIndex > leadIndex);
});
