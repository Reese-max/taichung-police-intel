import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { councilorRankExamplesSentence, applyCouncilorRankExamples, applyCouncilorRankLead } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const A = { id: 1, kind: "council_qa", proposer: "王小明議員", title: "詐騙", event_date: "2026-05-01" };
const B = { id: 2, kind: "council_qa", proposer: "李大華", title: "詐騙車手", event_date: "2026-03-02" };
const C = { id: 3, kind: "council_qa", proposer: "王小明", title: "酒駕", event_date: "2026-04-10" };
const D = { id: 4, kind: "bill", title: "詐騙防制自治條例" };
const E = { id: 5, kind: "council_written_interpellation", proposer: "陳美麗、李大華", title: "警察人力", event_date: "2026-01-05" };
const records = [A, B, C, D, E];
const QUESTION = "哪些議員最常問詐騙？";
const EXAMPLES_TEXT = "這幾位議員最近問的題目：王小明 2026-05-01「詐騙」；李大華 2026-03-02「詐騙車手」；陳美麗 2026-01-05「警察人力」。";

test("each top councilor's newest question title follows the rank lead", () => {
  assert.deepEqual(councilorRankExamplesSentence(records, QUESTION), {
    text: EXAMPLES_TEXT,
    record_ids: [1, 2, 5],
  });
});

test("a co-signed record can be the newest for two names but its id is listed once", () => {
  const shared = [{ id: 30, kind: "council_qa", proposer: "張三豐、李四光", title: "監視器", event_date: "2026-06-01" }];
  assert.deepEqual(councilorRankExamplesSentence(shared, QUESTION), {
    text: "這幾位議員最近問的題目：張三豐 2026-06-01「監視器」；李四光 2026-06-01「監視器」。",
    record_ids: [30],
  });
});

test("undated names are marked and brackets and line breaks in titles become spaces", () => {
  const pair = [
    { id: 20, kind: "council_qa", proposer: "有日期", title: "詐騙", event_date: "2026-02-01" },
    { id: 21, kind: "council_qa", proposer: "無日期", title: "「警察」\n巡邏" },
  ];
  assert.deepEqual(councilorRankExamplesSentence(pair, QUESTION), {
    text: "這幾位議員最近問的題目：有日期 2026-02-01「詐騙」；無日期（日期未標示）「警察 巡邏」。",
    record_ids: [20, 21],
  });
});

test("titles longer than 30 characters are cut to 29 plus an ellipsis", () => {
  const long = [{ id: 40, kind: "council_qa", proposer: "長標題", title: "詐".repeat(40), event_date: "2026-01-01" }];
  const result = councilorRankExamplesSentence(long, QUESTION);
  assert.ok(result.text.includes(`「${"詐".repeat(29)}…」`));
});

test("non-matching input returns null", () => {
  assert.equal(councilorRankExamplesSentence(records, "王小明議員問過什麼？"), null);
  assert.equal(councilorRankExamplesSentence(records, "哪些議員問過詐騙？警察局怎麼答？"), null);
  assert.equal(councilorRankExamplesSentence([D], QUESTION), null);
  const blank = [{ id: 9, kind: "council_qa", proposer: "空白題", title: "   ", event_date: "2026-01-01" }];
  assert.equal(councilorRankExamplesSentence(blank, QUESTION), null);
});

test("the examples sentence is inserted right after the rank lead", () => {
  const sentences = applyCouncilorRankLead([
    { text: "本頁有 4 筆議會質詢問答。", record_ids: [1] },
    { text: "其他", record_ids: [1] },
  ], records, QUESTION);
  const result = applyCouncilorRankExamples(sentences, records, QUESTION);
  assert.equal(result.length, 3);
  assert.ok(result[0].text.startsWith("依本頁 4 筆質詢紀錄"));
  assert.deepEqual(result[1], { text: EXAMPLES_TEXT, record_ids: [1, 2, 5] });
  assert.deepEqual(result[2], { text: "其他", record_ids: [1] });
});

test("non-matching input returns the same array reference", () => {
  const noLead = [{ text: "不相干的句子。", record_ids: [1] }];
  assert.equal(applyCouncilorRankExamples(noLead, records, QUESTION), noLead);
  const sentences = [{ text: "本頁有 4 筆議會質詢問答。", record_ids: [1] }];
  assert.equal(applyCouncilorRankExamples(sentences, records, "王小明議員問過什麼？"), sentences);
  for (const value of [null, undefined, "x"]) {
    assert.equal(applyCouncilorRankExamples(value, records, QUESTION), value);
  }
});

test("national ask applies the examples right after the councilor rank lead", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  const examples = source.indexOf("applyCouncilorRankExamples(answer.sentences, result.records, question)");
  const lead = source.indexOf("applyCouncilorRankLead(answer.sentences, result.records, question)");
  const bill = source.indexOf("applyBillResultLead(answer.sentences");
  assert.ok(examples > -1);
  assert.ok(examples > lead);
  assert.ok(examples < bill);
});
