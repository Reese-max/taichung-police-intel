import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { uncoveredInternalDocSentence, UNCOVERED_INTERNAL_DOC_KEYWORDS, UNCOVERED_INTERNAL_DOC_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredInternalDocSentence returns the internal document coverage note", () => {
  assert.deepEqual(uncoveredInternalDocSentence("臺中市警察局本月的勤務分配表在哪裡看？"), {
    text: UNCOVERED_INTERNAL_DOC_NOTE,
    record_ids: [],
  });
});

test("uncoveredInternalDocSentence matches every internal document keyword", () => {
  for (const keyword of UNCOVERED_INTERNAL_DOC_KEYWORDS) {
    assert.notEqual(uncoveredInternalDocSentence(`請問${keyword}怎麼查？`), null, keyword);
  }
});

test("uncoveredInternalDocSentence stays silent for council questions and non-strings", () => {
  assert.equal(uncoveredInternalDocSentence("臺中市議會哪些議員質詢過酒駕？"), null);
  assert.equal(uncoveredInternalDocSentence("臺中市議會最近一次會議紀錄有哪些警政質詢？"), null);
  assert.equal(uncoveredInternalDocSentence("員警勤務過重的質詢有哪些？"), null);
  assert.equal(uncoveredInternalDocSentence(undefined), null);
  assert.equal(uncoveredInternalDocSentence(null), null);
  assert.equal(uncoveredInternalDocSentence(123), null);
});

test("UNCOVERED_INTERNAL_DOC_NOTE names the missing data and stays short without links", () => {
  assert.ok(UNCOVERED_INTERNAL_DOC_NOTE.includes("簽呈"));
  assert.ok(UNCOVERED_INTERNAL_DOC_NOTE.includes("勤務分配表"));
  assert.ok(UNCOVERED_INTERNAL_DOC_NOTE.includes("不是機關內部文件"));
  assert.ok(!UNCOVERED_INTERNAL_DOC_NOTE.includes("http"));
  assert.ok(Array.from(UNCOVERED_INTERNAL_DOC_NOTE).length <= 200);
});

test("ask handler prepends the internal document coverage note", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("uncoveredInternalDocSentence(question)"));
  assert.ok(source.includes("answer.sentences.unshift(uncoveredInternalDoc)"));
  const importLine = source.split("\n").find(line => line.includes("from \"./national-empty-hint.js\""));
  assert.ok(importLine !== undefined && importLine.includes("uncoveredInternalDocSentence"));
});
