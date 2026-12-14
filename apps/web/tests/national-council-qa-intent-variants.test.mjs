import assert from "node:assert/strict";
import test from "node:test";

import { councilQaIntentPrefix, LATEST_DAY_PREFIX, UNCLEAR_REPLY_PREFIX } from "../../../workers/query-gateway/src/national-forecast.js";

const QA = "質詢問答（依日期由新到舊）：";
const ROSTER = "依本頁質詢問答，提問議員與質詢日期：";

test("councilQaIntentPrefix maps everyday reply phrasings to the qa list", () => {
  assert.equal(councilQaIntentPrefix("警察局對監視器的質詢怎麼回覆？"), QA);
  assert.equal(councilQaIntentPrefix("警察局對酒駕取締是怎麼回的？"), QA);
  assert.equal(councilQaIntentPrefix("局長當時如何說明？"), QA);
});

test("councilQaIntentPrefix does not treat 怎麼回事 as a reply question", () => {
  assert.equal(councilQaIntentPrefix("警察局怎麼回事？"), null);
});

test("councilQaIntentPrefix maps unclear-reply phrasings to the unclear-reply sentence", () => {
  assert.equal(councilQaIntentPrefix("哪些質詢警察局沒有明確回覆？"), UNCLEAR_REPLY_PREFIX);
});

test("councilQaIntentPrefix maps councilor roster phrasings to the roster sentence", () => {
  assert.equal(councilQaIntentPrefix("哪幾個議員問過監視器？"), ROSTER);
  assert.equal(councilQaIntentPrefix("哪個議員最常質詢詐騙？"), ROSTER);
  assert.equal(councilQaIntentPrefix("哪一位市議員問過科技執法？"), ROSTER);
});

test("councilQaIntentPrefix maps latest-meeting phrasings to the latest-day sentence", () => {
  assert.equal(councilQaIntentPrefix("吳佩芸議員最後一次質詢警察局是什麼時候？"), LATEST_DAY_PREFIX);
  assert.equal(councilQaIntentPrefix("最新一場業務質詢有哪些議員發言？"), LATEST_DAY_PREFIX);
});

test("councilQaIntentPrefix keeps existing mappings unchanged", () => {
  assert.equal(councilQaIntentPrefix("哪些議員問過詐騙？"), ROSTER);
  assert.equal(councilQaIntentPrefix("警察局對 科技執法 怎麼答？"), QA);
  assert.equal(councilQaIntentPrefix("臺中市議案統計"), null);
});
