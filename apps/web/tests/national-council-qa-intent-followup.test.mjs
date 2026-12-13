import assert from "node:assert/strict";
import test from "node:test";

import { councilQaIntentPrefix, promoteCouncilQaIntentSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const MERGED_FOLLOWUP = "桃園市議會議員在市政總質詢問過警察局哪些交通問題？；桃園市警察局當時怎麼答？";

test("councilQaIntentPrefix uses the follow-up's own wording after a full-width semicolon", () => {
  assert.equal(
    councilQaIntentPrefix(MERGED_FOLLOWUP),
    "質詢問答（依日期由新到舊）：");
});

test("councilQaIntentPrefix picks the follow-up tracking intent over the earlier councilor intent", () => {
  assert.equal(
    councilQaIntentPrefix("臺中市議會議員質詢過哪些詐騙議題？；警察局有答應會後提供資料嗎？"),
    "答復中含會後追蹤承諾");
});

test("councilQaIntentPrefix falls back to an earlier segment when the last has no intent", () => {
  assert.equal(
    councilQaIntentPrefix("臺中市議會哪些議員質詢過酒駕？；那個呢？"),
    "依本頁質詢問答，提問議員與質詢日期：");
});

test("councilQaIntentPrefix scans three segments from last to first", () => {
  assert.equal(
    councilQaIntentPrefix("臺中市議會哪些議員質詢過酒駕？；他們最近一次是什麼時候問的？；那個呢？"),
    "最近一次質詢日的質詢問答");
});

test("councilQaIntentPrefix keeps the old check order when there is no semicolon", () => {
  assert.equal(
    councilQaIntentPrefix("臺中市議會哪些議員問過警察局怎麼答？"),
    "依本頁質詢問答，提問議員與質詢日期：");
  assert.equal(councilQaIntentPrefix(null), null);
});

test("promoteCouncilQaIntentSentence promotes the sentence matching the follow-up intent", () => {
  const sentences = [
    { text: "共找到 3 筆紀錄。", record_ids: [1] },
    { text: "依本頁質詢問答，提問議員與質詢日期：…", record_ids: [2] },
    { text: "質詢問答（依日期由新到舊）：…", record_ids: [3] },
    { text: "這些紀錄最近一次同步於 2026-12-08（資料截至日期）。", record_ids: [] },
  ];
  const result = promoteCouncilQaIntentSentence(sentences, MERGED_FOLLOWUP);
  assert.deepEqual(result.map(entry => entry.record_ids), [[1], [3], [2], []]);
});
