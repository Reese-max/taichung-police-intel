import { test } from "node:test";
import assert from "node:assert/strict";
import { latestMeetingLeadSentence, applyLatestMeetingLead } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const W1 = { id: 21, kind: "council_written_interpellation", title: "萬華分局巡邏警力", proposer: "徐立信", event_date: "2026-10-15" };
const W2 = { id: 22, kind: "council_written_interpellation", title: "路口監視器維護", proposer: "李四端、王小明", event_date: "2026-10-15" };
const W3 = { id: 23, kind: "council_written_interpellation", title: "詐騙宣導", proposer: "徐立信", event_date: "2026-09-01" };
const records = [W1, W2, W3];
const councilorQuestion = "臺北市議會徐立信議員最近一次書面質詢問了什麼？";
const councilorExpected = { text: "徐立信議員最近一次書面質詢是 2026-10-15，問了「萬華分局巡邏警力」。", record_ids: [21] };

test("written interpellations answer latest-day questions", () => {
  assert.deepEqual(latestMeetingLeadSentence(records, "臺北市議會最近一次書面質詢是哪一天？哪些議員問了什麼？"), {
    text: "最近一次書面質詢是 2026-10-15，徐立信議員問「萬華分局巡邏警力」、李四端議員問「路口監視器維護」。",
    record_ids: [21, 22],
  });
  assert.deepEqual(latestMeetingLeadSentence(records, councilorQuestion), councilorExpected);
  assert.deepEqual(latestMeetingLeadSentence(records, "王小明議員最近一次書面質詢問了什麼？"), {
    text: "王小明議員最近一次書面質詢是 2026-10-15，問了「路口監視器維護」。", record_ids: [22],
  });
});

test("written lead dedupes titles and keeps long titles in source text", () => {
  const five = ["甲", "乙", "丙", "丁", "甲"].map((title, index) => ({
    id: 30 + index, kind: "council_written_interpellation", title, proposer: "徐立信", event_date: "2026-10-15",
  }));
  assert.deepEqual(latestMeetingLeadSentence(five, councilorQuestion), {
    text: "徐立信議員最近一次書面質詢是 2026-10-15，問了「甲」、「乙」、「丙」等 5 筆。", record_ids: [30, 31, 32],
  });
  const lead = latestMeetingLeadSentence([{ ...W1, title: "甲".repeat(50) }], councilorQuestion);
  assert.ok(lead.text.includes(`「${"甲".repeat(29)}…」`));
  assert.ok(lead.source_text.includes(`「${"甲".repeat(50)}」`));
});

test("council Q&A still wins over written interpellations", () => {
  const mixed = [
    { id: 3, kind: "council_qa", title: "酒駕取締", proposer: "張三豐", event_date: "2026-11-05", case_number: "第4屆第7次定期會 市政總質詢" },
    { ...W1, event_date: "2026-12-01" },
  ];
  assert.deepEqual(latestMeetingLeadSentence(mixed, "臺中市議會最近一次質詢警察局問了什麼？"), {
    text: "最近一次質詢警察局是 2026-11-05（第4屆第7次定期會 市政總質詢），議員問了「酒駕取締」。", record_ids: [3],
  });
});

test("ineligible records and non-matching questions have no lead", () => {
  assert.equal(latestMeetingLeadSentence([{ ...W1, event_date: null }], councilorQuestion), null);
  assert.equal(latestMeetingLeadSentence(records, "徐立信議員最近一次書面質詢警察局怎麼答？"), null);
  assert.equal(latestMeetingLeadSentence(records, "徐立信議員問過什麼？"), null);
});

test("apply replaces the generic written-interpellation lead", () => {
  const sentences = [
    { text: "本頁有 3 筆議員書面質詢，最近一筆是 2026-10-15。", record_ids: [21, 22, 23] },
    { text: "其他", record_ids: [21] },
  ];
  const result = applyLatestMeetingLead(sentences, records, councilorQuestion);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], councilorExpected);
  assert.deepEqual(result[1], sentences[1]);
});
