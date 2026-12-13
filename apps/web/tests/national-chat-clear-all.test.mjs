import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { CHAT_STORAGE_KEY, clearConversations, loadConversations, saveConversations } from "../lib/national-chat-store.js";

const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

function fakeStorage() {
  const map = new Map();
  return {
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(key, String(value)); },
    removeItem(key) { map.delete(key); },
  };
}

test("clearConversations wipes every saved conversation", () => {
  const storage = fakeStorage();
  saveConversations(storage, [{ id: "a", title: "t", updatedAt: 1, turns: [{ question: "q", status: "done", data: null }] }]);
  assert.equal(loadConversations(storage).length, 1);
  assert.equal(clearConversations(storage), true);
  assert.deepEqual(loadConversations(storage), []);
});

test("clearConversations removes exactly CHAT_STORAGE_KEY", () => {
  const removed = [];
  const storage = { removeItem(key) { removed.push(key); } };
  assert.equal(clearConversations(storage), true);
  assert.deepEqual(removed, [CHAT_STORAGE_KEY]);
});

test("clearConversations returns false when removeItem throws", () => {
  const storage = { removeItem() { throw new Error("denied"); } };
  assert.equal(clearConversations(storage), false);
});

test("clearConversations returns false for missing storage", () => {
  assert.equal(clearConversations(null), false);
  assert.equal(clearConversations(undefined), false);
});

test("ask page wires a clear-all button in the history drawer", () => {
  for (const marker of [
    "clearConversations(",
    "function clearAllConversations()",
    "onClick={clearAllConversations}",
    "清除全部對話紀錄",
    "清除這個瀏覽器裡的全部對話紀錄？清除後無法復原。",
    "無法清除對話紀錄，請改用瀏覽器設定清除網站資料。",
    "setConversations([])",
  ]) {
    assert.ok(askPage.includes(marker), `ask page should include ${marker}`);
  }
});
