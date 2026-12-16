import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { uncoveredPersonnelSentence, UNCOVERED_PERSONNEL_KEYWORDS, UNCOVERED_PERSONNEL_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredPersonnelSentence returns the personnel coverage note", () => {
  assert.deepEqual(uncoveredPersonnelSentence("臺中市警察局今年的陞遷作業時程是什麼？"), {
    text: UNCOVERED_PERSONNEL_NOTE,
    record_ids: [],
  });
});

test("uncoveredPersonnelSentence matches every personnel keyword", () => {
  for (const keyword of UNCOVERED_PERSONNEL_KEYWORDS) {
    assert.notEqual(uncoveredPersonnelSentence(`請問${keyword}怎麼查？`), null, keyword);
  }
});

test("uncoveredPersonnelSentence stays silent for council questions and non-strings", () => {
  assert.equal(uncoveredPersonnelSentence("臺中市議會哪些議員質詢過酒駕？"), null);
  assert.equal(uncoveredPersonnelSentence(undefined), null);
  assert.equal(uncoveredPersonnelSentence(null), null);
  assert.equal(uncoveredPersonnelSentence(123), null);
});

test("UNCOVERED_PERSONNEL_NOTE names the missing data and stays short without links", () => {
  assert.ok(UNCOVERED_PERSONNEL_NOTE.includes("陞遷"));
  assert.ok(UNCOVERED_PERSONNEL_NOTE.includes("警察特考"));
  assert.ok(UNCOVERED_PERSONNEL_NOTE.includes("不是人事資料"));
  assert.ok(!UNCOVERED_PERSONNEL_NOTE.includes("http"));
  assert.ok(Array.from(UNCOVERED_PERSONNEL_NOTE).length <= 200);
});

test("ask handler prepends the personnel coverage note", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("uncoveredPersonnelSentence(question)"));
  assert.ok(source.includes("answer.sentences.unshift(uncoveredPersonnel)"));
  const importLine = source.split("\n").find(line => line.includes("from \"./national-empty-hint.js\""));
  assert.ok(importLine !== undefined && importLine.includes("uncoveredPersonnelSentence"));
});
