import { test } from "node:test";
import assert from "node:assert/strict";
import { forecastLeadSentence, requestedTopicCount } from "../../../workers/query-gateway/src/national-forecast-lead.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "王小明", title: "詐騙" },
  { id: 2, kind: "council_qa", proposer: "王小明", title: "詐騙" },
  { id: 3, kind: "council_qa", proposer: "王小明", title: "詐騙" },
  { id: 4, kind: "council_qa", proposer: "王小明", title: "酒駕" },
  { id: 5, kind: "council_qa", proposer: "王小明", title: "酒駕" },
  { id: 6, kind: "council_qa", proposer: "王小明", title: "毒品" },
  { id: 7, kind: "council_qa", proposer: "王小明", title: "竊盜" },
  { id: 8, kind: "council_qa", proposer: "王小明", title: "監視器" },
];

test("requestedTopicCount parses the asked-for count", () => {
  assert.equal(requestedTopicCount("前五名"), 5);
  assert.equal(requestedTopicCount("前 5 大"), 5);
  assert.equal(requestedTopicCount("前３名"), 3);
  assert.equal(requestedTopicCount("三個警政議題"), 3);
  assert.equal(requestedTopicCount("十大治安話題"), 10);
});

test("requestedTopicCount rejects out-of-range and non-count phrasings", () => {
  assert.equal(requestedTopicCount("前十二名"), null);
  assert.equal(requestedTopicCount("前0名"), null);
  assert.equal(requestedTopicCount("前三個月"), null);
  assert.equal(requestedTopicCount("這兩屆"), null);
  assert.equal(requestedTopicCount("第4屆以來"), null);
  assert.equal(requestedTopicCount("最近一個會期"), null);
  assert.equal(requestedTopicCount("前一屆"), null);
  assert.equal(requestedTopicCount(null), null);
});

test("forecast lead lists five topics when the question asks 前五名", () => {
  assert.deepEqual(
    forecastLeadSentence(records, "臺中市議會下個會期最可能被問的前五名警政議題是什麼？"),
    {
      text: "依過去質詢次數推估，最可能再被問的警政議題是詐騙（3 筆）、酒駕（2 筆）、毒品（1 筆）、竊盜（1 筆）、監視器（1 筆）。",
      record_ids: [1, 2, 3, 4, 5, 6, 7, 8],
    });
});

test("forecast lead lists two topics when the question asks 2個議題", () => {
  assert.deepEqual(
    forecastLeadSentence(records, "下個會期最可能被追問的2個議題？"),
    {
      text: "依過去質詢次數推估，最可能再被問的警政議題是詐騙（3 筆）、酒駕（2 筆）。",
      record_ids: [1, 2, 3, 4, 5],
    });
});

test("forecast lead notes the shortfall when fewer topics than asked exist", () => {
  assert.deepEqual(
    forecastLeadSentence(records, "下個會期最可能被問的前十大警政議題？"),
    {
      text: "依過去質詢次數推估，最可能再被問的警政議題是詐騙（3 筆）、酒駕（2 筆）、毒品（1 筆）、竊盜（1 筆）、監視器（1 筆）（本頁只找到 5 個，少於問的 10 個）。",
      record_ids: [1, 2, 3, 4, 5, 6, 7, 8],
    });
});

test("forecast lead defaults to three topics when no count is asked", () => {
  const lead = forecastLeadSentence(records, "下個會期最可能被追問的警政議題是什麼？");
  assert.equal(lead.text, "依過去質詢次數推估，最可能再被問的警政議題是詐騙（3 筆）、酒駕（2 筆）、毒品（1 筆）。");
});
