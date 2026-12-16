import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { uncoveredOfficialsSentence, UNCOVERED_OFFICIALS_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredOfficialsSentence returns the officials coverage note", () => {
  assert.deepEqual(uncoveredOfficialsSentence("臺中市警察局局長是誰？"), {
    text: UNCOVERED_OFFICIALS_NOTE,
    record_ids: [],
  });
});

test("uncoveredOfficialsSentence matches chief and roster questions", () => {
  const questions = [
    "第一分局分局長叫什麼名字？",
    "警政署署長是誰",
    "派出所所長姓名",
    "刑警大隊大隊長是誰",
    "高雄市警察局主管名單",
    "新北市警察局幹部名單",
    "臺北市警察局組織架構圖",
  ];
  for (const question of questions) {
    assert.notEqual(uncoveredOfficialsSentence(question), null, question);
  }
});

test("uncoveredOfficialsSentence stays silent for council replies and non-strings", () => {
  assert.equal(uncoveredOfficialsSentence("臺中市警察局長怎麼答復酒駕質詢？"), null);
  assert.equal(uncoveredOfficialsSentence("臺中市警察局長被問到霧峰分局整建時，在審查會上怎麼說明？"), null);
  assert.equal(uncoveredOfficialsSentence("臺中市議會議員最近質詢警察局哪些議題？"), null);
  assert.equal(uncoveredOfficialsSentence(undefined), null);
  assert.equal(uncoveredOfficialsSentence(null), null);
  assert.equal(uncoveredOfficialsSentence(123), null);
});

test("UNCOVERED_OFFICIALS_NOTE names the missing data and stays short without links", () => {
  assert.ok(UNCOVERED_OFFICIALS_NOTE.includes("首長"));
  assert.ok(UNCOVERED_OFFICIALS_NOTE.includes("不是首長或主管名單"));
  assert.ok(!UNCOVERED_OFFICIALS_NOTE.includes("http"));
  assert.ok(Array.from(UNCOVERED_OFFICIALS_NOTE).length <= 200);
});

test("ask handler prepends the officials coverage note between the service and budget notes", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("uncoveredOfficialsSentence(question)"));
  assert.ok(source.includes("answer.sentences.unshift(uncoveredOfficials)"));
  const importLine = source.split("\n").find(line => line.includes("from \"./national-empty-hint.js\""));
  assert.ok(importLine !== undefined && importLine.includes("uncoveredOfficialsSentence"));
  assert.ok(source.indexOf("answer.sentences.unshift(uncoveredOfficials)") > source.indexOf("answer.sentences.unshift(uncoveredService)"));
  assert.ok(source.indexOf("answer.sentences.unshift(uncoveredOfficials)") < source.indexOf("answer.sentences.unshift(uncoveredBudget)"));
});
