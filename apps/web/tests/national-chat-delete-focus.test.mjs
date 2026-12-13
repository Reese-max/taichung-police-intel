import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { conversationFocusAfterDelete } from "../lib/national-chat-store.js";

const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("conversationFocusAfterDelete returns the next entry id", () => {
  assert.equal(conversationFocusAfterDelete([{ id: "a" }, { id: "b" }, { id: "c" }], "b"), "c");
  assert.equal(conversationFocusAfterDelete([{ id: "a" }, { id: "b" }, { id: "c" }], "a"), "b");
});

test("conversationFocusAfterDelete falls back to the previous entry for the last item", () => {
  assert.equal(conversationFocusAfterDelete([{ id: "a" }, { id: "b" }, { id: "c" }], "c"), "b");
});

test("conversationFocusAfterDelete returns null for single entry, unknown id and non-array input", () => {
  assert.equal(conversationFocusAfterDelete([{ id: "a" }], "a"), null);
  assert.equal(conversationFocusAfterDelete([{ id: "a" }, { id: "b" }], "zzz"), null);
  assert.equal(conversationFocusAfterDelete(null, "a"), null);
});

test("conversationFocusAfterDelete skips non-entry items and does not mutate the input", () => {
  const input = [null, { id: "a" }, 5, { id: "b" }];
  assert.equal(conversationFocusAfterDelete(input, "a"), "b");
  assert.equal(input.length, 4);
  assert.deepEqual(input, [null, { id: "a" }, 5, { id: "b" }]);
});

test("ask page marks conversation buttons and moves focus inside the history list after delete", () => {
  for (const marker of [
    "conversationFocusAfterDelete(visibleConversations, id)",
    "data-conversation-id={item.id}",
    "dataset.conversationId === focusId",
  ]) {
    assert.ok(askPage.includes(marker), `ask page should include ${marker}`);
  }
  const body = askPage.slice(
    askPage.indexOf("function deleteConversation(id)"),
    askPage.indexOf("function clearAllConversations"));
  assert.ok(body.includes("historyCloseRef.current?.focus()"));
  assert.ok(!body.includes("else inputRef.current?.focus()"));
});
