import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { uncoveredForeignSentence, UNCOVERED_FOREIGN_PATTERN, UNCOVERED_FOREIGN_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredForeignSentence returns the foreign coverage note", () => {
  assert.deepEqual(uncoveredForeignSentence("日本警察怎麼處理酒駕？"), {
    text: UNCOVERED_FOREIGN_NOTE,
    record_ids: [],
  });
});

test("uncoveredForeignSentence matches foreign system and practice questions", () => {
  for (const question of [
    "各國的做法有哪些？",
    "國外經驗可以參考嗎？",
    "新加坡警方如何取締詐騙？",
    "美國制度怎麼規定？",
    "有沒有國際經驗？",
    "先進國家警政做法",
  ]) {
    assert.notEqual(uncoveredForeignSentence(question), null, question);
  }
});

test("uncoveredForeignSentence stays silent for foreign nationals, overseas fraud and non-strings", () => {
  assert.equal(uncoveredForeignSentence("外國人犯罪的質詢有哪些？"), null);
  assert.equal(uncoveredForeignSentence("外籍移工逃逸議員怎麼問？"), null);
  assert.equal(uncoveredForeignSentence("國外詐騙機房的質詢"), null);
  assert.equal(uncoveredForeignSentence("臺中市議會議員最近質詢警察局哪些議題？"), null);
  assert.equal(uncoveredForeignSentence(undefined), null);
  assert.equal(uncoveredForeignSentence(null), null);
  assert.equal(uncoveredForeignSentence(123), null);
});

test("UNCOVERED_FOREIGN_NOTE names the missing data and stays short without links", () => {
  assert.ok(UNCOVERED_FOREIGN_NOTE.includes("外國"));
  assert.ok(UNCOVERED_FOREIGN_NOTE.includes("不是外國官方資料"));
  assert.ok(!UNCOVERED_FOREIGN_NOTE.includes("http"));
  assert.ok(Array.from(UNCOVERED_FOREIGN_NOTE).length <= 200);
});

test("ask handler prepends the foreign coverage note after the oversight note", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("uncoveredForeignSentence(question)"));
  assert.ok(source.includes("answer.sentences.unshift(uncoveredForeign)"));
  const importLine = source.split("\n").find(line => line.includes("from \"./national-empty-hint.js\""));
  assert.ok(importLine !== undefined && importLine.includes("uncoveredForeignSentence"));
  assert.ok(source.indexOf("answer.sentences.unshift(uncoveredForeign)") > source.indexOf("answer.sentences.unshift(uncoveredOversight)"));
  assert.ok(source.indexOf("answer.sentences.unshift(uncoveredForeign)") < source.indexOf("answer.sentences.unshift(uncoveredBudget)"));
});
