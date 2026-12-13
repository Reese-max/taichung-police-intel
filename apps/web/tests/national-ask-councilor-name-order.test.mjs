import assert from "node:assert/strict";
import test from "node:test";
import { councilorNameFromQuestion } from "../../../workers/query-gateway/src/national-ask.js";

test("councilorNameFromQuestion finds a name written after 議員", () => {
  assert.equal(councilorNameFromQuestion("臺中市議員吳佩芸最近一次質詢警察局是什麼時候？"), "吳佩芸");
  assert.equal(councilorNameFromQuestion("請問議員 陳雅倫 在 2026 年問過警察局哪些事"), "陳雅倫");
  assert.equal(councilorNameFromQuestion("桃園市議員陳雅倫在2026年問過警察局哪些事？"), "陳雅倫");
});

test("councilorNameFromQuestion finds a name written before 市議員", () => {
  assert.equal(councilorNameFromQuestion("吳佩芸市議員問過警察局哪些事？"), "吳佩芸");
  assert.equal(councilorNameFromQuestion("徐立信市議員對萬華分局提過什麼質詢"), "徐立信");
});

test("councilorNameFromQuestion rejects generic references to councilors", () => {
  assert.equal(councilorNameFromQuestion("臺中市議員最近一次質詢警察局是什麼時候？"), null);
  assert.equal(councilorNameFromQuestion("去年高雄市議員質詢過什麼"), null);
  assert.equal(councilorNameFromQuestion("新北市議員有哪些人問過警察人力"), null);
  assert.equal(councilorNameFromQuestion("臺北市議員們問過哪些事"), null);
});

test("councilorNameFromQuestion keeps existing matches unchanged", () => {
  assert.equal(councilorNameFromQuestion("臺中市議會吳佩芸議員最近一次質詢警察局是什麼時候？"), "吳佩芸");
  assert.equal(councilorNameFromQuestion("臺中市議會張廖大明議員問過警察局哪些事？"), "張廖大明");
  assert.equal(councilorNameFromQuestion("高雄市議會哪幾位議員每次警消衛環業務質詢都會發言？"), null);
});
