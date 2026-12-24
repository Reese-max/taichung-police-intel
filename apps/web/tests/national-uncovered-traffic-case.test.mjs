import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { uncoveredTrafficCaseSentence, UNCOVERED_TRAFFIC_CASE_KEYWORDS, UNCOVERED_TRAFFIC_CASE_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredTrafficCaseSentence returns the traffic case coverage note", () => {
  assert.deepEqual(uncoveredTrafficCaseSentence("我的車被拖吊了要去哪裡領？"), {
    text: UNCOVERED_TRAFFIC_CASE_NOTE,
    record_ids: [],
  });
});

test("uncoveredTrafficCaseSentence matches every traffic case keyword", () => {
  for (const keyword of UNCOVERED_TRAFFIC_CASE_KEYWORDS) {
    assert.notEqual(uncoveredTrafficCaseSentence(`請問${keyword}怎麼辦？`), null, keyword);
  }
});

test("uncoveredTrafficCaseSentence stays silent for council questions and non-strings", () => {
  assert.equal(uncoveredTrafficCaseSentence("臺中市議員質詢拖吊業務有哪些？"), null);
  assert.equal(uncoveredTrafficCaseSentence("議員質詢交通罰單收入"), null);
  assert.equal(uncoveredTrafficCaseSentence("臺中市交通事故統計"), null);
  assert.equal(uncoveredTrafficCaseSentence(undefined), null);
  assert.equal(uncoveredTrafficCaseSentence(null), null);
  assert.equal(uncoveredTrafficCaseSentence(123), null);
});

test("UNCOVERED_TRAFFIC_CASE_NOTE names the missing data and stays short without links", () => {
  assert.ok(UNCOVERED_TRAFFIC_CASE_NOTE.includes("罰單"));
  assert.ok(UNCOVERED_TRAFFIC_CASE_NOTE.includes("拖吊"));
  assert.ok(UNCOVERED_TRAFFIC_CASE_NOTE.includes("事故"));
  assert.ok(UNCOVERED_TRAFFIC_CASE_NOTE.includes("不是個別案件資料"));
  assert.ok(!UNCOVERED_TRAFFIC_CASE_NOTE.includes("http"));
  assert.ok(Array.from(UNCOVERED_TRAFFIC_CASE_NOTE).length <= 200);
});

test("ask handler prepends the traffic case coverage note after the contact note", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("uncoveredTrafficCaseSentence(question)"));
  assert.ok(source.includes("answer.sentences.unshift(uncoveredTrafficCase)"));
  const importLine = source.split("\n").find(line => line.includes("from \"./national-empty-hint.js\""));
  assert.ok(importLine !== undefined && importLine.includes("uncoveredTrafficCaseSentence"));
  assert.ok(source.indexOf("answer.sentences.unshift(uncoveredTrafficCase)") > source.indexOf("answer.sentences.unshift(uncoveredContact)"));
});
