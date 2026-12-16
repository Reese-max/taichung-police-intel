import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { uncoveredOversightSentence, UNCOVERED_OVERSIGHT_KEYWORDS, UNCOVERED_OVERSIGHT_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredOversightSentence returns the oversight coverage note", () => {
  assert.deepEqual(uncoveredOversightSentence("監察院對警察局的糾正案有哪些？"), {
    text: UNCOVERED_OVERSIGHT_NOTE,
    record_ids: [],
  });
});

test("uncoveredOversightSentence matches every oversight keyword", () => {
  for (const keyword of UNCOVERED_OVERSIGHT_KEYWORDS) {
    assert.notEqual(uncoveredOversightSentence(`請問${keyword}的資料？`), null, keyword);
  }
});

test("uncoveredOversightSentence stays silent for unrelated questions and non-strings", () => {
  assert.equal(uncoveredOversightSentence("臺中市議會議員最近質詢警察局哪些議題？"), null);
  assert.equal(uncoveredOversightSentence("警察人員獎懲標準修正草案"), null);
  assert.equal(uncoveredOversightSentence("立法院委員質詢警政署詐騙"), null);
  assert.equal(uncoveredOversightSentence(undefined), null);
  assert.equal(uncoveredOversightSentence(null), null);
  assert.equal(uncoveredOversightSentence(123), null);
});

test("UNCOVERED_OVERSIGHT_NOTE names the missing data and stays short without links", () => {
  assert.ok(UNCOVERED_OVERSIGHT_NOTE.includes("監察院"));
  assert.ok(UNCOVERED_OVERSIGHT_NOTE.includes("糾正案"));
  assert.ok(UNCOVERED_OVERSIGHT_NOTE.includes("彈劾"));
  assert.ok(UNCOVERED_OVERSIGHT_NOTE.includes("懲戒法院"));
  assert.ok(UNCOVERED_OVERSIGHT_NOTE.includes("不是監察院或懲戒法院文件"));
  assert.ok(!UNCOVERED_OVERSIGHT_NOTE.includes("http"));
  assert.ok(Array.from(UNCOVERED_OVERSIGHT_NOTE).length <= 200);
});

test("ask handler prepends the oversight coverage note after the remedy note", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("uncoveredOversightSentence(question)"));
  assert.ok(source.includes("answer.sentences.unshift(uncoveredOversight)"));
  const importLine = source.split("\n").find(line => line.includes("from \"./national-empty-hint.js\""));
  assert.ok(importLine !== undefined && importLine.includes("uncoveredOversightSentence"));
  assert.ok(source.indexOf("answer.sentences.unshift(uncoveredOversight)") > source.indexOf("answer.sentences.unshift(uncoveredRemedy)"));
  assert.ok(source.indexOf("answer.sentences.unshift(uncoveredOversight)") < source.indexOf("answer.sentences.unshift(uncoveredBudget)"));
});
