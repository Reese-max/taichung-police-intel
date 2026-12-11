import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatDraftCount, CHAT_QUESTION_LIMIT } from "../lib/national-chat.js";

test("CHAT_QUESTION_LIMIT is 200", () => {
  assert.equal(CHAT_QUESTION_LIMIT, 200);
});

test("chatDraftCount hides the count for short or non-string values", () => {
  assert.equal(chatDraftCount(""), "");
  assert.equal(chatDraftCount("a".repeat(149)), "");
  assert.equal(chatDraftCount(undefined), "");
  assert.equal(chatDraftCount(42), "");
});

test("chatDraftCount shows the count from 150 code units", () => {
  assert.equal(chatDraftCount("a".repeat(150)), "150 / 200 字");
  assert.equal(chatDraftCount("a".repeat(199)), "199 / 200 字");
});

test("chatDraftCount marks the limit as reached", () => {
  assert.equal(chatDraftCount("a".repeat(200)), "200 / 200 字（已達上限）");
});

test("chatDraftCount falls back to 200 for an invalid limit", () => {
  assert.equal(chatDraftCount("a".repeat(10), 0), "");
});

test("chatDraftCount honours a custom limit", () => {
  assert.equal(chatDraftCount("a".repeat(60), 100), "60 / 100 字");
});

test("ask page wires the draft counter into the composer", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  assert.ok(page.includes("chatDraftCount(draft)"));
  assert.ok(page.includes("national-chat-count"));
  assert.ok(page.includes("maxLength={CHAT_QUESTION_LIMIT}"));
});

test("national.css styles the draft counter", async () => {
  const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");
  assert.ok(css.includes(".national-chat-count"));
});
