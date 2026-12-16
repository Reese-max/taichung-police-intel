import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { uncoveredServiceSentence, UNCOVERED_SERVICE_KEYWORDS, UNCOVERED_SERVICE_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredServiceSentence returns the service coverage note", () => {
  assert.deepEqual(uncoveredServiceSentence("良民證怎麼申請？"), {
    text: UNCOVERED_SERVICE_NOTE,
    record_ids: [],
  });
});

test("uncoveredServiceSentence matches every service keyword", () => {
  for (const keyword of UNCOVERED_SERVICE_KEYWORDS) {
    const question = `請問${keyword}的資料？`;
    assert.notEqual(uncoveredServiceSentence(question), null, keyword);
  }
});

test("uncoveredServiceSentence stays silent for other topics and non-strings", () => {
  assert.equal(uncoveredServiceSentence("臺中市議會議員最近質詢警察局哪些議題？"), null);
  assert.equal(uncoveredServiceSentence("報案紀錄查詢"), null);
  assert.equal(uncoveredServiceSentence("立法院委員質詢警政署詐騙"), null);
  assert.equal(uncoveredServiceSentence(undefined), null);
  assert.equal(uncoveredServiceSentence(null), null);
  assert.equal(uncoveredServiceSentence(123), null);
});

test("UNCOVERED_SERVICE_NOTE names the missing data and stays short without links", () => {
  assert.ok(UNCOVERED_SERVICE_NOTE.includes("良民證"));
  assert.ok(UNCOVERED_SERVICE_NOTE.includes("不是申辦說明"));
  assert.ok(!UNCOVERED_SERVICE_NOTE.includes("http"));
  assert.ok(Array.from(UNCOVERED_SERVICE_NOTE).length <= 200);
});

test("ask handler prepends the service coverage note between the foreign and budget notes", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("uncoveredServiceSentence(question)"));
  assert.ok(source.includes("answer.sentences.unshift(uncoveredService)"));
  const importLine = source.split("\n").find(line => line.includes("from \"./national-empty-hint.js\""));
  assert.ok(importLine !== undefined && importLine.includes("uncoveredServiceSentence"));
  assert.ok(source.indexOf("answer.sentences.unshift(uncoveredService)") > source.indexOf("answer.sentences.unshift(uncoveredForeign)"));
  assert.ok(source.indexOf("answer.sentences.unshift(uncoveredService)") < source.indexOf("answer.sentences.unshift(uncoveredBudget)"));
});
