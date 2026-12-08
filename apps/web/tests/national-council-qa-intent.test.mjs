import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { councilQaIntentPrefix, promoteCouncilQaIntentSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const sentence = (text, id) => ({ text, record_ids: [id] });

const sampleInput = () => [
  sentence("共找到 9 筆紀錄。", 1),
  sentence("質詢問答（依日期由新到舊）：…", 2),
  sentence("答復中含會後追蹤承諾的 1 筆：…", 3),
  sentence("警察局答復時間軸（共 2 筆）：…", 4),
  sentence("這些紀錄最近一次同步於 2026-12-08（資料截至日期）。", 5),
];

test("councilQaIntentPrefix maps tracking questions to the follow-up sentence", () => {
  assert.equal(
    councilQaIntentPrefix("吳議員要求會後提供的資料還沒結案的有哪些？"),
    "答復中含會後追蹤承諾");
});

test("councilQaIntentPrefix maps forecast questions to the forecast sentence", () => {
  assert.equal(
    councilQaIntentPrefix("下次定期會警察局可能被問什麼？"),
    "依本頁質詢問答排序，議員較常問警察局的警政詞：");
});

test("councilQaIntentPrefix prefers consistency intent over generic answers", () => {
  assert.equal(
    councilQaIntentPrefix("監視器的質詢過去怎麼答？前後說法一致嗎？"),
    "警察局答復時間軸");
});

test("councilQaIntentPrefix maps councilor questions to the councilor sentence", () => {
  assert.equal(
    councilQaIntentPrefix("哪些議員問過詐騙？"),
    "依本頁質詢問答，提問議員與質詢日期：");
});

test("councilQaIntentPrefix maps generic answer questions to the qa list", () => {
  assert.equal(
    councilQaIntentPrefix("警察局對 科技執法 怎麼答？"),
    "質詢問答（依日期由新到舊）：");
});

test("councilQaIntentPrefix returns null without intent or for non-strings", () => {
  assert.equal(councilQaIntentPrefix("臺中市議案統計"), null);
  assert.equal(councilQaIntentPrefix(null), null);
});

test("promoteCouncilQaIntentSentence moves the tracking sentence to index 1", () => {
  const input = sampleInput();
  const result = promoteCouncilQaIntentSentence(input, "還沒結案的追蹤事項？");
  assert.deepEqual(result.map(entry => entry.record_ids[0]), [1, 3, 2, 4, 5]);
  assert.equal(result[1], input[2]);
  assert.notEqual(result, input);
  assert.deepEqual(input.map(entry => entry.record_ids[0]), [1, 2, 3, 4, 5]);
});

test("promoteCouncilQaIntentSentence moves the timeline sentence to index 1", () => {
  const input = sampleInput();
  const result = promoteCouncilQaIntentSentence(input, "前後說法一致嗎？");
  assert.deepEqual(result.map(entry => entry.record_ids[0]), [1, 4, 2, 3, 5]);
});

test("promoteCouncilQaIntentSentence returns the same array when nothing to promote", () => {
  const input = sampleInput();
  assert.equal(promoteCouncilQaIntentSentence(input, "怎麼答？"), input);
  assert.equal(promoteCouncilQaIntentSentence(input, "議案統計"), input);
  assert.equal(promoteCouncilQaIntentSentence(input, "會被問什麼"), input);
});

test("promoteCouncilQaIntentSentence passes through non-arrays and short arrays", () => {
  assert.equal(promoteCouncilQaIntentSentence(null, "追蹤"), null);
  const single = [sentence("共找到 1 筆紀錄。", 1)];
  assert.equal(promoteCouncilQaIntentSentence(single, "追蹤"), single);
});

test("national-ask promotes the intent-matched council_qa sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("answer.sentences = promoteCouncilQaIntentSentence(answer.sentences, question)"));
  assert.ok(source.includes("answer.sentences = prioritizeCouncilQaSentences(answer.sentences)"));
});
