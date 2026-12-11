import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { CHAT_STORAGE_KEY, isChatStorageEvent } from "../lib/national-chat-store.js";

const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("isChatStorageEvent accepts the chat key and the clear-all null key", () => {
  assert.equal(isChatStorageEvent({ key: CHAT_STORAGE_KEY }), true);
  assert.equal(isChatStorageEvent({ key: null }), true);
});

test("isChatStorageEvent rejects non-events and unrelated keys", () => {
  assert.equal(isChatStorageEvent(undefined), false);
  assert.equal(isChatStorageEvent(null), false);
  assert.equal(isChatStorageEvent("x"), false);
  assert.equal(isChatStorageEvent({}), false);
  assert.equal(isChatStorageEvent({ key: "other-key" }), false);
  assert.equal(isChatStorageEvent({ key: "national-chat-conversations-v0" }), false);
  assert.equal(isChatStorageEvent({ key: 1 }), false);
});

test("ask page refreshes the conversation list on storage events", () => {
  assert.ok(askPage.includes("isChatStorageEvent"));
  assert.ok(askPage.includes('addEventListener("storage"'));
  assert.ok(askPage.includes('removeEventListener("storage"'));
});
