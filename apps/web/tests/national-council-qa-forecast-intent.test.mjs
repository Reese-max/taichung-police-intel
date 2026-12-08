import assert from "node:assert/strict";
import test from "node:test";

import { councilQaIntentPrefix, promoteCouncilQaIntentSentence, REASK_PREFIX } from "../../../workers/query-gateway/src/national-forecast.js";

const FORECAST = "依本頁質詢問答排序，議員較常問警察局的警政詞：";

const sentence = (text, id) => ({ text, record_ids: [id] });

test("councilQaIntentPrefix maps next-session phrasings to the forecast sentence", () => {
  assert.equal(councilQaIntentPrefix("下個會期警察局最可能被追問哪些議題？"), FORECAST);
  assert.equal(councilQaIntentPrefix("下一個會期議員會問什麼？"), FORECAST);
  assert.equal(councilQaIntentPrefix("下會期可能會被質詢的警政議題？"), FORECAST);
});

test("councilQaIntentPrefix maps may-be-asked phrasing to the forecast sentence", () => {
  assert.equal(councilQaIntentPrefix("臺中市警察局可能被議員質詢什麼？"), FORECAST);
});

test("councilQaIntentPrefix keeps existing forecast phrasings", () => {
  assert.equal(councilQaIntentPrefix("下次定期會警察局可能被問什麼？"), FORECAST);
});

test("councilQaIntentPrefix keeps earlier intents and non-forecast questions", () => {
  assert.equal(councilQaIntentPrefix("警察局被追問時怎麼答？"), "質詢問答（依日期由新到舊）：");
  assert.equal(councilQaIntentPrefix("這個會期審查了哪些警察局議案？"), null);
  assert.equal(councilQaIntentPrefix("下個會期議員會再追問承諾的事嗎？"), REASK_PREFIX);
});

test("promoteCouncilQaIntentSentence moves the forecast sentence to index 1", () => {
  const input = [
    sentence("共找到 9 筆紀錄。", 1),
    sentence("質詢問答（依日期由新到舊）：…", 2),
    sentence("依本頁質詢問答，提問議員與質詢日期：…", 3),
    sentence(FORECAST + "詐騙 3 筆。", 4),
  ];
  const result = promoteCouncilQaIntentSentence(input, "下個會期警察局最可能被追問哪些議題？");
  assert.deepEqual(result.map(entry => entry.record_ids[0]), [1, 4, 2, 3]);
});
