import assert from "node:assert/strict";
import test from "node:test";
import { councilorNameFromQuestion } from "../../../workers/query-gateway/src/national-ask.js";

test("councilorNameFromQuestion keeps four-character compound-surname names", () => {
  assert.equal(councilorNameFromQuestion("臺中市議會張廖大明議員問過警察局哪些事？"), "張廖大明");
  assert.equal(councilorNameFromQuestion("新北市歐陽小華議員對警察人力提過什麼質詢"), "歐陽小華");
  assert.equal(councilorNameFromQuestion("桃園市議會 范姜志明 議員最近質詢什麼"), "范姜志明");
});

test("councilorNameFromQuestion keeps three-character names that start with a compound surname", () => {
  assert.equal(councilorNameFromQuestion("請問歐陽龍議員問過什麼"), "歐陽龍");
});

test("councilorNameFromQuestion regressions", () => {
  assert.equal(councilorNameFromQuestion("臺中市議會吳佩芸議員最近一次質詢警察局是什麼時候？"), "吳佩芸");
  assert.equal(councilorNameFromQuestion("臺北市議會徐立信議員對萬華分局提過什麼質詢？"), "徐立信");
  assert.equal(councilorNameFromQuestion("高雄市議會哪幾位議員每次警消衛環業務質詢都會發言？"), null);
  assert.equal(councilorNameFromQuestion(null), null);
});
