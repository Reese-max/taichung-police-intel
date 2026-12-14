import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { councilorRankLeadSentence, applyCouncilorRankLead } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const A = { id: 1, kind: "council_qa", proposer: "王小明議員", title: "詐騙", event_date: "2026-05-01" };
const B = { id: 2, kind: "council_qa", proposer: "李大華", title: "詐騙車手", event_date: "2026-03-02" };
const C = { id: 3, kind: "council_qa", proposer: "王小明", title: "酒駕", event_date: "2026-04-10" };
const D = { id: 4, kind: "bill", title: "詐騙防制自治條例" };
const E = { id: 5, kind: "council_written_interpellation", proposer: "陳美麗、李大華", title: "警察人力", event_date: "2026-01-05" };
const records = [A, B, C, D, E];
const QUESTION = "哪些議員最常問詐騙？";
const LEAD_TEXT = "依本頁 4 筆質詢紀錄，共 3 位議員提問，筆數最多的是王小明（2 筆，最近 2026-05-01）、李大華（2 筆，最近 2026-03-02）、陳美麗（1 筆，最近 2026-01-05）。";

test("which-councilor question opens with councilors ranked by record count", () => {
  assert.deepEqual(councilorRankLeadSentence(records, QUESTION), {
    text: LEAD_TEXT,
    record_ids: [1, 2, 3, 5],
  });
});

test("the rank lead replaces the generic summary and is prepended otherwise", () => {
  const sentences = [
    { text: "本頁有 4 筆議會質詢問答。", record_ids: [1, 2, 3, 5] },
    { text: "其他", record_ids: [1] },
  ];
  const result = applyCouncilorRankLead(sentences, records, QUESTION);
  assert.equal(result.length, 2);
  assert.equal(result[0].text, LEAD_TEXT);
  assert.deepEqual(result[1], { text: "其他", record_ids: [1] });
  const other = [{ text: "其他內容。", record_ids: [1] }];
  const prepended = applyCouncilorRankLead(other, records, QUESTION);
  assert.equal(prepended.length, 2);
  assert.equal(prepended[0].text, LEAD_TEXT);
  assert.deepEqual(prepended[1], { text: "其他內容。", record_ids: [1] });
});

test("only the top five councilors are listed and undated names show no date", () => {
  const six = ["趙大明", "錢二華", "孫三英", "李四傑", "周五豪", "吳六郎"].map((name, i) => ({
    id: 10 + i, kind: "council_qa", proposer: name, title: "詐騙", event_date: `2026-01-0${i + 1}`,
  }));
  const lead = councilorRankLeadSentence(six, QUESTION);
  assert.ok(lead.text.includes("共 6 位議員提問"));
  assert.equal(lead.text.match(/（\d+ 筆/g).length, 5);
  assert.ok(!lead.text.includes("趙大明"));
  assert.deepEqual(lead.record_ids, [11, 12, 13, 14, 15]);
  const undated = [
    { id: 20, kind: "council_qa", proposer: "有日期", title: "詐騙", event_date: "2026-02-01" },
    { id: 21, kind: "council_qa", proposer: "無日期", title: "詐騙" },
  ];
  const lead2 = councilorRankLeadSentence(undated, QUESTION);
  assert.ok(lead2.text.includes("無日期（1 筆）"));
  assert.ok(!lead2.text.includes("無日期（1 筆，最近"));
});

test("non-matching input returns the same array reference", () => {
  const sentences = [{ text: "本頁有 4 筆議會質詢問答。", record_ids: [1, 2, 3, 5] }];
  assert.equal(applyCouncilorRankLead(sentences, records, "下個會期最可能被追問的警政議題是什麼？"), sentences);
  assert.equal(applyCouncilorRankLead(sentences, records, "哪些議員問過詐騙？警察局怎麼答？"), sentences);
  assert.equal(applyCouncilorRankLead(sentences, records, "王小明議員問過什麼？"), sentences);
  assert.equal(applyCouncilorRankLead(sentences, [D], QUESTION), sentences);
  for (const value of [null, undefined, "x"]) {
    assert.equal(applyCouncilorRankLead(value, records, QUESTION), value);
  }
});

test("national ask applies the councilor rank lead after the forecast lead", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("applyCouncilorRankLead(answer.sentences, result.records, question)"));
});
