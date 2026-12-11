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

function assertInputUnchanged(list, a, b, c) {
  assert.equal(list.length, 3);
  assert.equal(list[0], a);
  assert.equal(list[1], b);
  assert.equal(list[2], c);
}

test("saveConversations stores the full list when it fits", () => {
  const list = makeList();
  const [a, b, c] = list;
  const storage = quotaStorage(JSON.stringify(list).length);
  assert.equal(saveConversations(storage, list), true);
  assert.deepEqual(storedIds(storage), ["a", "b", "c"]);
  assertInputUnchanged(list, a, b, c);
});

test("saveConversations drops the oldest conversations until the write fits", () => {
  const list = makeList();
  const [a, b, c] = list;

  const twoStorage = quotaStorage(JSON.stringify([a, b]).length);
  assert.equal(saveConversations(twoStorage, list), true);
  assert.deepEqual(storedIds(twoStorage), ["a", "b"]);
  assertInputUnchanged(list, a, b, c);

  const oneStorage = quotaStorage(JSON.stringify([a]).length);
  assert.equal(saveConversations(oneStorage, list), true);
  assert.deepEqual(storedIds(oneStorage), ["a"]);
  assertInputUnchanged(list, a, b, c);
});

test("saveConversations returns false when even a single conversation exceeds the quota", () => {
  const list = makeList();
  const [a, b, c] = list;
  const storage = quotaStorage(10);
  assert.equal(saveConversations(storage, list), false);
  assert.equal(storage.getItem(CHAT_STORAGE_KEY), null);
  assertInputUnchanged(list, a, b, c);
});

test("saveConversations returns false for unusable storage", () => {
  const list = makeList();
  const [a, b, c] = list;
  const alwaysThrow = {
    setItem() { throw new Error("QuotaExceededError"); },
    getItem() { return null; },
  };
  assert.equal(saveConversations(alwaysThrow, list), false);
  assertInputUnchanged(list, a, b, c);
  assert.equal(saveConversations(null, list), false);
  assertInputUnchanged(list, a, b, c);
});

test("saveConversations writes an empty array as []", () => {
  const empty = [];
  const storage = quotaStorage(1000);
  assert.equal(saveConversations(storage, empty), true);
  assert.equal(storage.getItem(CHAT_STORAGE_KEY), "[]");
  assert.equal(empty.length, 0);
});

test("saveConversations returns false instead of throwing for hostile inputs", () => {
  const storage = quotaStorage(1000);
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  assert.equal(saveConversations(storage, proxy), false);
  const throwingLength = new Proxy(["x"], {
    get(target, prop, receiver) {
      if (prop === "length") throw new Error("boom");
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.equal(saveConversations(storage, throwingLength), false);
});
