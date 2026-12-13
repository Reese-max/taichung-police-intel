import assert from "node:assert/strict";
import test from "node:test";
import { councilorNameFromQuestion, standaloneFromHistory } from "../../../workers/query-gateway/src/national-ask.js";

test("follow-up that only switches the councilor keeps the previous topic", () => {
  const history = ["臺中市議員林大明問過警察局哪些詐騙質詢？"];
  assert.equal(standaloneFromHistory("那吳佩芸議員呢？", history), "臺中市議員吳佩芸問過警察局哪些詐騙質詢？");
  assert.equal(standaloneFromHistory("吳佩芸議員呢？", history), "臺中市議員吳佩芸問過警察局哪些詐騙質詢？");
  assert.equal(standaloneFromHistory("那吳佩芸議員怎麼問的？", history), "臺中市議員吳佩芸問過警察局哪些詐騙質詢？");
});

test("follow-up councilor switch rewrites plural-councilor and nameless previous questions", () => {
  assert.equal(standaloneFromHistory("那吳佩芸議員呢？", ["臺中市議會哪些議員質詢過酒駕？"]), "臺中市議會吳佩芸議員質詢過酒駕？");
  assert.equal(standaloneFromHistory("那吳佩芸議員呢？", ["臺中市詐騙質詢"]), "臺中市吳佩芸議員詐騙質詢");
});

test("resolved questions expose the new councilor name", () => {
  assert.equal(councilorNameFromQuestion("臺中市議員吳佩芸問過警察局哪些詐騙質詢？"), "吳佩芸");
  assert.equal(councilorNameFromQuestion("臺中市議會吳佩芸議員質詢過酒駕？"), "吳佩芸");
  assert.equal(councilorNameFromQuestion("臺中市吳佩芸議員詐騙質詢"), "吳佩芸");
});

test("a follow-up naming a councilor plus a new topic does not swallow the topic", () => {
  const resolved = standaloneFromHistory("那吳佩芸議員的交通質詢呢？", ["臺中市議員林大明問過警察局哪些詐騙質詢？"]);
  assert.ok(resolved.includes("交通"));
  assert.ok(!resolved.includes("詐騙"));
});

test("pronoun follow-ups keep the previous question unchanged", () => {
  assert.equal(standaloneFromHistory("那他呢？", ["臺中市議員林大明問過警察局哪些質詢？"]), "臺中市議員林大明問過警察局哪些質詢？");
});
