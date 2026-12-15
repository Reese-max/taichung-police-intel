import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { termGrowthLeadSentence, applyTermGrowthLead } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const records = [
  { id: 7, kind: "council_written_interpellation", event_date: "2025-07-10", title: "路燈改善" },
  { id: 1, kind: "council_written_interpellation", event_date: "2025-01-10", title: "酒駕取締" },
  { id: 2, kind: "council_written_interpellation", event_date: "2025-02-10", title: "監視器維修" },
  { id: 3, kind: "council_written_interpellation", event_date: "2025-03-10", title: "詐騙宣導" },
  { id: 4, kind: "council_written_interpellation", event_date: "2025-04-10", title: "警察查緝詐騙車手" },
  { id: 5, kind: "council_written_interpellation", event_date: "2025-05-10", title: "警察監視器增設" },
  { id: 6, kind: "council_written_interpellation", event_date: "2025-06-10", title: "警察追查詐騙集團監視器" },
  { id: 9, kind: "council_written_interpellation", title: "詐騙詐騙" },
];
const question = "臺北市議會最近書面質詢數量增加最多的警政主題是什麼？";
const expected = { text: "依本頁 7 筆有日期紀錄，較新 4 筆（2025-04-10 起）比較舊 3 筆增加最多的警政議題是「詐騙」（1→2 筆）、「監視器」（1→2 筆）。", record_ids: [4, 5, 6] };

test("term-growth lead names the topics that grew most", () => {
  assert.deepEqual(termGrowthLeadSentence(records, question), expected);
  assert.equal(termGrowthLeadSentence(records, "臺北市議會有哪些書面質詢？"), null);
  assert.equal(termGrowthLeadSentence(records, "警察局對數量增加最多的詐騙質詢怎麼答？"), null);
  assert.equal(termGrowthLeadSentence(records.slice(0, 3), question), null);
  // Topical records all sit in the older half, so nothing grows.
  assert.equal(termGrowthLeadSentence([
    { id: 1, kind: "council_written_interpellation", event_date: "2025-05-10", title: "酒駕取締" },
    { id: 2, kind: "council_written_interpellation", event_date: "2025-06-10", title: "監視器維修" },
    { id: 7, kind: "council_written_interpellation", event_date: "2025-07-10", title: "路燈改善" },
    { id: 8, kind: "council_written_interpellation", event_date: "2025-08-10", title: "公園綠化" },
  ], question), null);
  assert.equal(termGrowthLeadSentence(null, question), null);
  assert.equal(termGrowthLeadSentence(records, null), null);
});

test("lead replaces generic text or prepends and preserves unmatched input", () => {
  const tail = { text: "其他內容" };
  const generic = [{ text: "本頁有 7 筆議員書面質詢。", record_ids: [1] }, tail];
  assert.deepEqual(applyTermGrowthLead(generic, records, question), [expected, tail]);
  const other = [{ text: "共找到 7 筆" }, tail];
  assert.deepEqual(applyTermGrowthLead(other, records, question), [expected, ...other]);
  assert.strictEqual(applyTermGrowthLead(other, records, "臺北市議會有哪些書面質詢？"), other);
  assert.equal(applyTermGrowthLead(null, records, question), null);
});

test("national-ask applies the term-growth lead", () => {
  assert.ok(readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8").includes("applyTermGrowthLead(answer.sentences, result.records, question)"));
});
