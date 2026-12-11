import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STORAGE_KEY, saveConversations } from "../lib/national-chat-store.js";

function quotaStorage(limit) {
  const map = new Map();
  return {
    setItem(key, value) {
      if (value.length > limit) throw new Error("QuotaExceededError");
      map.set(key, value);
    },
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
  };
}

const makeConversation = (id, updatedAt) => ({
  id,
  title: `對話 ${id}`,
  updatedAt,
  turns: [{ question: "Q", status: "done", data: { pad: "x".repeat(1000) } }],
});

function makeList() {
  return [makeConversation("a", 3), makeConversation("b", 2), makeConversation("c", 1)];
}

function storedIds(storage) {
  return JSON.parse(storage.getItem(CHAT_STORAGE_KEY)).map(entry => entry.id);
}

test("saveConversations stores the full list when it fits", () => {
  const list = makeList();
  const storage = quotaStorage(JSON.stringify(list).length);
  assert.equal(saveConversations(storage, list), true);
  assert.deepEqual(storedIds(storage), ["a", "b", "c"]);
  assert.equal(list.length, 3);
});

test("saveConversations drops the oldest conversations until the write fits", () => {
  const list = makeList();
  const [a, b, c] = list;

  const twoStorage = quotaStorage(JSON.stringify([a, b]).length);
  assert.equal(saveConversations(twoStorage, list), true);
  assert.deepEqual(storedIds(twoStorage), ["a", "b"]);

  const oneStorage = quotaStorage(JSON.stringify([a]).length);
  assert.equal(saveConversations(oneStorage, list), true);
  assert.deepEqual(storedIds(oneStorage), ["a"]);

  assert.equal(list.length, 3);
  assert.equal(list[0], a);
  assert.equal(list[1], b);
  assert.equal(list[2], c);
});

test("saveConversations returns false when even a single conversation exceeds the quota", () => {
  const list = makeList();
  const storage = quotaStorage(10);
  assert.equal(saveConversations(storage, list), false);
  assert.equal(storage.getItem(CHAT_STORAGE_KEY), null);
  assert.equal(list.length, 3);
});

test("saveConversations returns false for unusable storage", () => {
  const list = makeList();
  const alwaysThrow = {
    setItem() { throw new Error("QuotaExceededError"); },
    getItem() { return null; },
  };
  assert.equal(saveConversations(alwaysThrow, list), false);
  assert.equal(saveConversations(null, list), false);
});

test("saveConversations writes an empty array as []", () => {
  const storage = quotaStorage(1000);
  assert.equal(saveConversations(storage, []), true);
  assert.equal(storage.getItem(CHAT_STORAGE_KEY), "[]");
});
