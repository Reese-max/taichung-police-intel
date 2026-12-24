import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { uncoveredContactSentence, UNCOVERED_CONTACT_KEYWORDS, UNCOVERED_CONTACT_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredContactSentence returns the contact coverage note", () => {
  assert.deepEqual(uncoveredContactSentence("臺中市第一分局的聯絡電話是多少？"), {
    text: UNCOVERED_CONTACT_NOTE,
    record_ids: [],
  });
});

test("uncoveredContactSentence matches every contact keyword", () => {
  for (const keyword of UNCOVERED_CONTACT_KEYWORDS) {
    assert.notEqual(uncoveredContactSentence(`請問${keyword}怎麼查？`), null, keyword);
  }
});

test("uncoveredContactSentence stays silent for council questions and non-strings", () => {
  assert.equal(uncoveredContactSentence("臺中市議會哪些議員質詢過酒駕？"), null);
  assert.equal(uncoveredContactSentence("議員質詢報案系統改善有哪些？"), null);
  assert.equal(uncoveredContactSentence(undefined), null);
  assert.equal(uncoveredContactSentence(null), null);
  assert.equal(uncoveredContactSentence(123), null);
});

test("UNCOVERED_CONTACT_KEYWORDS skips words already rejected as restricted input", () => {
  assert.ok(!UNCOVERED_CONTACT_KEYWORDS.includes("電話號碼"));
  assert.ok(!UNCOVERED_CONTACT_KEYWORDS.includes("住址"));
});

test("UNCOVERED_CONTACT_NOTE names the missing data and stays short without links", () => {
  assert.ok(UNCOVERED_CONTACT_NOTE.includes("電話"));
  assert.ok(UNCOVERED_CONTACT_NOTE.includes("地址"));
  assert.ok(UNCOVERED_CONTACT_NOTE.includes("不是機關聯絡資料"));
  assert.ok(!UNCOVERED_CONTACT_NOTE.includes("http"));
  assert.ok(Array.from(UNCOVERED_CONTACT_NOTE).length <= 200);
});

test("ask handler prepends the contact coverage note after the internal doc note", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("uncoveredContactSentence(question)"));
  assert.ok(source.includes("answer.sentences.unshift(uncoveredContact)"));
  const importLine = source.split("\n").find(line => line.includes("from \"./national-empty-hint.js\""));
  assert.ok(importLine !== undefined && importLine.includes("uncoveredContactSentence"));
  assert.ok(source.indexOf("answer.sentences.unshift(uncoveredContact)") > source.indexOf("answer.sentences.unshift(uncoveredInternalDoc)"));
});
