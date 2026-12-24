import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { uncoveredCouncilorProfileSentence, UNCOVERED_COUNCILOR_PROFILE_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredCouncilorProfileSentence returns the councilor profile coverage note", () => {
  assert.deepEqual(uncoveredCouncilorProfileSentence("臺中市議會吳佩芸議員是哪個黨的？"), {
    text: UNCOVERED_COUNCILOR_PROFILE_NOTE,
    record_ids: [],
  });
});

test("uncoveredCouncilorProfileSentence matches party, district, platform and election questions", () => {
  const questions = [
    "吳佩芸議員的黨籍",
    "桃園市議員所屬政黨",
    "陳雅倫議員是什麼黨",
    "徐立信議員是哪一黨",
    "新北市議員政見",
    "高雄市議員競選承諾",
    "臺南市議員得票數",
    "臺中市議員選舉結果",
    "吳佩芸議員是哪個選區",
    "陳雅倫議員選區在哪",
    "徐立信議員學經歷",
  ];
  for (const question of questions) {
    assert.notEqual(uncoveredCouncilorProfileSentence(question), null, question);
  }
});

test("uncoveredCouncilorProfileSentence stays silent for council records and non-strings", () => {
  assert.equal(uncoveredCouncilorProfileSentence("臺中市議會吳佩芸議員最近一次質詢警察局是什麼時候？問了哪些議題？"), null);
  assert.equal(uncoveredCouncilorProfileSentence("桃園市警察局長在工作報告中承諾要改善的事項有哪些？"), null);
  assert.equal(uncoveredCouncilorProfileSentence("臺中市議會哪些議員問過的事，警察局還沒有明確答復？"), null);
  assert.equal(uncoveredCouncilorProfileSentence("臺中市警察局局長是誰？"), null);
  assert.equal(uncoveredCouncilorProfileSentence(undefined), null);
  assert.equal(uncoveredCouncilorProfileSentence(null), null);
  assert.equal(uncoveredCouncilorProfileSentence(123), null);
});

test("UNCOVERED_COUNCILOR_PROFILE_NOTE names the missing data and stays short without links", () => {
  assert.ok(UNCOVERED_COUNCILOR_PROFILE_NOTE.includes("黨籍"));
  assert.ok(UNCOVERED_COUNCILOR_PROFILE_NOTE.includes("不是議員個人或選舉資料"));
  assert.ok(!UNCOVERED_COUNCILOR_PROFILE_NOTE.includes("http"));
  assert.ok(Array.from(UNCOVERED_COUNCILOR_PROFILE_NOTE).length <= 200);
});

test("ask handler prepends the councilor profile coverage note between the officials and budget notes", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("uncoveredCouncilorProfileSentence(question)"));
  assert.ok(source.includes("answer.sentences.unshift(uncoveredCouncilorProfile)"));
  const importLine = source.split("\n").find(line => line.includes("from \"./national-empty-hint.js\""));
  assert.ok(importLine !== undefined && importLine.includes("uncoveredCouncilorProfileSentence"));
  assert.ok(source.indexOf("answer.sentences.unshift(uncoveredCouncilorProfile)") > source.indexOf("answer.sentences.unshift(uncoveredOfficials)"));
  assert.ok(source.indexOf("answer.sentences.unshift(uncoveredCouncilorProfile)") < source.indexOf("answer.sentences.unshift(uncoveredBudget)"));
});
