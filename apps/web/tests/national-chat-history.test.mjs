import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { conversationListItems } from "../lib/national-chat-store.js";

test("conversation list items filter invalid entries without changing their order", () => {
  assert.deepEqual(conversationListItems(null, "a"), []);
  assert.deepEqual(conversationListItems("x", "a"), []);
  const input = [
    { id: "a", title: " 臺中市詐騙 ", updatedAt: 30, turns: [] },
    null,
    { id: 7, title: "bad", updatedAt: 20, turns: [] },
    { id: "b", title: "   ", updatedAt: 10, turns: [] },
  ];
  assert.deepEqual(conversationListItems(input, "b"), [
    { id: "a", title: "臺中市詐騙", updatedAt: 30, active: false },
    { id: "b", title: "未命名對話", updatedAt: 10, active: true },
  ]);
  assert.equal(input.length, 4);
});

test("ask page exposes conversation history and its styles", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");
  for (const needle of ["conversationListItems(conversations, conversationId)", 'aria-label="對話紀錄"', "aria-current", "selectConversation(", "skipSaveRef", "setConversations(", "還沒有對話紀錄"]) {
    assert.ok(page.includes(needle), `ask page is missing ${needle}`);
  }
  assert.ok(!page.includes("dangerouslySetInnerHTML"));
  assert.ok(css.includes(".national-chat-history"));
  assert.ok(css.includes("@media (min-width: 1100px)"));
});
