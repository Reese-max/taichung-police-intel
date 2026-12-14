import assert from "node:assert/strict";
import test from "node:test";

import { councilQaIntentPrefix, promoteCouncilQaIntentSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const sentence = (text, id) => ({ text, record_ids: [id] });

test("councilQaIntentPrefix maps a single councilor's asked topics to the qa list", () => {
  assert.equal(
    councilQaIntentPrefix("臺中市議會王大明議員過去問過警察局什麼？"),
    "質詢問答（依日期由新到舊）：");
});

test("councilQaIntentPrefix maps a single councilor's interpellated issues to the qa list", () => {
  assert.equal(
    councilQaIntentPrefix("新北市議會李小華議員質詢過哪些警政議題？"),
    "質詢問答（依日期由新到舊）：");
});

test("councilQaIntentPrefix keeps roster intent for who-asked questions", () => {
  for (const question of [
    "哪些議員問過詐騙？",
    "臺中市議會哪位議員質詢過科技執法？",
    "誰質詢過警察人力？",
    "臺中市議會王大明議員問過詐騙嗎？",
  ]) {
    assert.equal(
      councilQaIntentPrefix(question),
      "依本頁質詢問答，提問議員與質詢日期：",
      question);
  }
});

test("promoteCouncilQaIntentSentence promotes the qa list for a single-councilor question", () => {
  const sentences = [
    sentence("共找到 3 筆紀錄。", 1),
    sentence("依本頁質詢問答，提問議員與質詢日期：…", 2),
    sentence("質詢問答（依日期由新到舊）：…", 3),
  ];
  const result = promoteCouncilQaIntentSentence(sentences, "臺中市議會王大明議員過去問過警察局什麼？");
  assert.deepEqual(result.map(entry => entry.record_ids), [[1], [3], [2]]);
});
