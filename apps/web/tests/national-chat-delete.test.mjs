import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { removeConversation } from "../lib/national-chat-store.js";

const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
const nationalCss = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");

test("removeConversation drops the matching entry and returns a new array", () => {
  const input = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.deepEqual(removeConversation(input, "b"), [{ id: "a" }, { id: "c" }]);
  assert.equal(input.length, 3);
});

test("removeConversation with no match returns same entries in a new array", () => {
  const list = [{ id: "a" }, { id: "b" }];
  const result = removeConversation(list, "zzz");
  assert.deepEqual(result, list);
  assert.notEqual(result, list);
});

test("removeConversation returns [] for non-array input", () => {
  assert.deepEqual(removeConversation(null, "a"), []);
  assert.deepEqual(removeConversation("x", "a"), []);
});

test("removeConversation drops null and non-object entries", () => {
  assert.deepEqual(removeConversation([null, { id: "a" }, 5], "a"), []);
});

test("ask page wires a delete button on each conversation list entry", () => {
  for (const marker of [
    "removeConversation(",
    "function deleteConversation(id)",
    "deleteConversation(item.id)",
    "window.confirm(",
    "刪除對話「",
    "national-chat-history-delete",
    "setSaveFailed(!saved)",
  ]) {
    assert.ok(askPage.includes(marker), `ask page should include ${marker}`);
  }
});

test("delete button keeps a 44px minimum touch target", () => {
  assert.match(nationalCss, /\.national-chat-history-delete\s*\{[^}]*min-height:\s*44px/);
});
