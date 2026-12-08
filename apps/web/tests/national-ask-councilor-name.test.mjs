import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { councilorNameFromQuestion } from "../../../workers/query-gateway/src/national-ask.js";

test("councilorNameFromQuestion extracts a 3-character councilor name", () => {
  assert.equal(councilorNameFromQuestion("臺中市議會吳佩芸議員最近一次質詢警察局是什麼時候？問了哪些議題？"), "吳佩芸");
  assert.equal(councilorNameFromQuestion("下次臺中市議會業務質詢，吳佩芸議員可能會問警察局什麼？依據是什麼？"), "吳佩芸");
  assert.equal(councilorNameFromQuestion("臺北市議會徐立信議員對萬華分局提過什麼質詢？"), "徐立信");
  assert.equal(councilorNameFromQuestion("請問 李大華 議員參加過哪幾場質詢"), "李大華");
});

test("councilorNameFromQuestion rejects generic references to councilors", () => {
  assert.equal(councilorNameFromQuestion("高雄市議會哪幾位議員每次警消衛環業務質詢都會發言？"), null);
  assert.equal(councilorNameFromQuestion("新北市議會有哪些議員以書面質詢問過警察人力？"), null);
  assert.equal(councilorNameFromQuestion("警察局對議員的答復"), null);
  assert.equal(councilorNameFromQuestion(null), null);
  assert.equal(councilorNameFromQuestion(""), null);
});

test("national ask wires the councilor-name retry", async () => {
  const source = await readFile(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilorNameFromQuestion(question)"));
  assert.ok(source.includes("proposer: councilorName"));
});
