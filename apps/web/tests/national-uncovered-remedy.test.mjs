import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { uncoveredRemedySentence, UNCOVERED_REMEDY_KEYWORDS, UNCOVERED_REMEDY_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredRemedySentence returns the remedy case coverage note", () => {
  assert.deepEqual(uncoveredRemedySentence("被警察處分後要怎麼提起訴願？"), {
    text: UNCOVERED_REMEDY_NOTE,
    record_ids: [],
  });
});

test("uncoveredRemedySentence matches every remedy keyword", () => {
  for (const keyword of UNCOVERED_REMEDY_KEYWORDS) {
    assert.notEqual(uncoveredRemedySentence(`請問${keyword}怎麼辦？`), null, keyword);
  }
});

test("uncoveredRemedySentence stays silent for council questions and non-strings", () => {
  assert.equal(uncoveredRemedySentence("臺中市議員質詢國賠案件有哪些？"), null);
  assert.equal(uncoveredRemedySentence("臺中市議會議員最近質詢警察局哪些議題？"), null);
  assert.equal(uncoveredRemedySentence(undefined), null);
  assert.equal(uncoveredRemedySentence(null), null);
  assert.equal(uncoveredRemedySentence(123), null);
});

test("UNCOVERED_REMEDY_NOTE names the missing data and stays short without links", () => {
  assert.ok(UNCOVERED_REMEDY_NOTE.includes("訴願"));
  assert.ok(UNCOVERED_REMEDY_NOTE.includes("行政訴訟"));
  assert.ok(UNCOVERED_REMEDY_NOTE.includes("國家賠償"));
  assert.ok(UNCOVERED_REMEDY_NOTE.includes("不是救濟個案資料"));
  assert.ok(!UNCOVERED_REMEDY_NOTE.includes("http"));
  assert.ok(Array.from(UNCOVERED_REMEDY_NOTE).length <= 200);
});

test("ask handler prepends the remedy coverage note after the traffic case note", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("uncoveredRemedySentence(question)"));
  assert.ok(source.includes("answer.sentences.unshift(uncoveredRemedy)"));
  const importLine = source.split("\n").find(line => line.includes("from \"./national-empty-hint.js\""));
  assert.ok(importLine !== undefined && importLine.includes("uncoveredRemedySentence"));
  assert.ok(source.indexOf("answer.sentences.unshift(uncoveredRemedy)") > source.indexOf("answer.sentences.unshift(uncoveredTrafficCase)"));
  assert.ok(source.indexOf("answer.sentences.unshift(uncoveredRemedy)") < source.indexOf("answer.sentences.unshift(uncoveredBudget)"));
});
