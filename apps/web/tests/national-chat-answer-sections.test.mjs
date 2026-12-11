import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatAnswerSections } from "../lib/national-chat.js";

const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

function items(count) {
  return Array.from({ length: count }, (_, index) => ({ text: String(index + 1) }));
}

test("chatAnswerSections shows the first 5 sentences and folds the rest", () => {
  const input = items(7);
  const result = chatAnswerSections(input);
  assert.deepEqual(result.lead.map(sentence => sentence.text), ["1", "2", "3", "4", "5"]);
  assert.deepEqual(result.more.map(sentence => sentence.text), ["6", "7"]);
  assert.equal(result.lead[0], input[0]);
  assert.equal(result.lead[4], input[4]);
  assert.equal(result.more[0], input[5]);
  assert.equal(result.more[1], input[6]);
});

test("chatAnswerSections keeps all sentences in lead at or under the limit", () => {
  const three = chatAnswerSections(items(3));
  assert.equal(three.lead.length, 3);
  assert.deepEqual(three.more, []);
  const five = chatAnswerSections(items(5));
  assert.equal(five.lead.length, 5);
  assert.deepEqual(five.more, []);
});

test("chatAnswerSections honors a custom positive limit", () => {
  const result = chatAnswerSections(items(7), 3);
  assert.equal(result.lead.length, 3);
  assert.equal(result.more.length, 4);
});

test("chatAnswerSections falls back to 5 for invalid limits", () => {
  for (const limit of [0, -1, 2.5, "3", null]) {
    const result = chatAnswerSections(items(7), limit);
    assert.equal(result.lead.length, 5, `limit ${JSON.stringify(limit)}`);
    assert.equal(result.more.length, 2, `limit ${JSON.stringify(limit)}`);
  }
});

test("chatAnswerSections returns empty sections for non-array input", () => {
  const empty = { lead: [], more: [] };
  assert.deepEqual(chatAnswerSections(null), empty);
  assert.deepEqual(chatAnswerSections("x"), empty);
  assert.deepEqual(chatAnswerSections(undefined), empty);
});

test("ask page folds extra answer sentences under a details element", () => {
  for (const needle of [
    "chatAnswerSections(",
    "<details",
    "national-chat-more",
    "顯示其餘",
    "chatAnswerSources(",
  ]) {
    assert.ok(askPage.includes(needle), `ask page is missing ${needle}`);
  }
  assert.ok(!askPage.includes("dangerouslySetInnerHTML"));
});
