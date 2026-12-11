import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  CHAT_STORAGE_KEY, MAX_CONVERSATIONS,
  getChatStorage, conversationTitle, loadConversations,
  upsertConversation, saveConversations,
} from "../lib/national-chat-store.js";

const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

function fakeStorage(initial) {
  const map = new Map();
  if (initial !== undefined) map.set(CHAT_STORAGE_KEY, initial);
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, value); },
    written: () => map.get(CHAT_STORAGE_KEY),
  };
}

const doneTurn = (question, extra = {}) => ({ id: 1, question, status: "done", data: null, error: "", ...extra });

test("loadConversations returns [] for unusable storage or malformed payloads", () => {
  assert.deepEqual(loadConversations(null), []);
  assert.deepEqual(loadConversations({ getItem() { throw new Error("denied"); } }), []);
  assert.deepEqual(loadConversations(fakeStorage("not json")), []);
  assert.deepEqual(loadConversations(fakeStorage("{}")), []);
});

test("loadConversations drops malformed entries and loading turns, sorts by updatedAt desc", () => {
  const storage = fakeStorage(JSON.stringify([
    { id: "old", title: "舊", updatedAt: 10, turns: [doneTurn("Q1")] },
    "junk",
    { id: "gone", title: "空", updatedAt: 5, turns: [{ question: "Q", status: "loading" }] },
    { id: "new", title: "新", updatedAt: 30, turns: [doneTurn("Q2"), { question: "Q3", status: "loading" }] },
    { id: 7, title: "bad id", updatedAt: 40, turns: [doneTurn("Q4")] },
    { id: "mid", title: "中", updatedAt: 20, turns: [{ question: "", status: "done" }, doneTurn("Q5")] },
  ]));
  const result = loadConversations(storage);
  assert.deepEqual(result.map(entry => entry.id), ["new", "mid", "old"]);
  assert.deepEqual(result[0].turns.map(turn => turn.question), ["Q2"]);
  assert.deepEqual(result[1].turns.map(turn => turn.question), ["Q5"]);
});

test("upsertConversation replaces an entry with the same id and puts it first", () => {
  const existing = [
    { id: "a", title: "A", updatedAt: 50, turns: [doneTurn("QA")] },
    { id: "b", title: "B", updatedAt: 40, turns: [doneTurn("QB")] },
  ];
  const next = upsertConversation(existing, { id: "a", title: "A2", updatedAt: 60, turns: [doneTurn("QA2")] });
  assert.equal(next.length, 2);
  assert.equal(next[0].id, "a");
  assert.equal(next[0].title, "A2");
  assert.equal(next[0].turns[0].question, "QA2");
  assert.equal(existing.length, 2);
});

test("upsertConversation drops loading turns and returns the list copy when none remain", () => {
  const existing = [{ id: "a", title: "A", updatedAt: 1, turns: [doneTurn("QA")] }];
  const next = upsertConversation(existing, {
    id: "x", title: "X", updatedAt: 9,
    turns: [{ question: "L", status: "loading" }, doneTurn("K")],
  });
  assert.equal(next[0].id, "x");
  assert.deepEqual(next[0].turns.map(turn => turn.question), ["K"]);

  const same = upsertConversation(existing, { id: "y", title: "Y", updatedAt: 9, turns: [{ question: "L", status: "loading" }] });
  assert.deepEqual(same, existing);
  assert.notEqual(same, existing);
});

test("upsertConversation keeps at most MAX_CONVERSATIONS and drops the oldest", () => {
  const existing = Array.from({ length: MAX_CONVERSATIONS }, (_, index) => ({
    id: `c${index}`, title: `T${index}`, updatedAt: index + 1, turns: [doneTurn(`Q${index}`)],
  }));
  const next = upsertConversation(existing, { id: "new", title: "N", updatedAt: 100, turns: [doneTurn("QN")] });
  assert.equal(next.length, MAX_CONVERSATIONS);
  assert.equal(next[0].id, "new");
  assert.equal(next.at(-1).id, "c1");
  assert.ok(!next.some(entry => entry.id === "c0"));
});

test("saveConversations writes JSON under CHAT_STORAGE_KEY and reports failure", () => {
  const storage = fakeStorage();
  const conversations = [{ id: "a", title: "A", updatedAt: 1, turns: [doneTurn("Q")] }];
  assert.equal(saveConversations(storage, conversations), true);
  assert.deepEqual(JSON.parse(storage.written()), conversations);
  assert.equal(saveConversations({ setItem() { throw new Error("QuotaExceededError"); } }, conversations), false);
  assert.equal(saveConversations(null, conversations), false);
});

test("getChatStorage guards falsy windows and throwing getters", () => {
  assert.equal(getChatStorage(null), null);
  const win = {};
  Object.defineProperty(win, "localStorage", { get() { throw new Error("denied"); } });
  assert.equal(getChatStorage(win), null);
  assert.equal(getChatStorage({ localStorage: null }), null);
  const storage = { getItem() { return null; } };
  assert.equal(getChatStorage({ localStorage: storage }), storage);
});

test("conversationTitle returns the first question trimmed and cut to 30 characters", () => {
  assert.equal(conversationTitle([]), "");
  assert.equal(conversationTitle([{ question: "   " }]), "");
  assert.equal(conversationTitle([{ question: "  你好嗎  " }]), "你好嗎");
  assert.equal(conversationTitle([{ question: "" }, { question: "  第二題 " }]), "第二題");
  const long = "一二三四五六七八九十".repeat(4);
  assert.equal(conversationTitle([{ question: long }]), long.slice(0, 30));
});

test("ask page persists conversations through the chat store", () => {
  for (const needle of [
    "national-chat-store.js",
    "loadConversations(getChatStorage(window))",
    "setTurns(restored.turns)",
    "saveConversations(",
    "loadConversations(",
    "新對話",
    "只存在這個瀏覽器",
    "重新整理後對話會消失",
  ]) {
    assert.ok(askPage.includes(needle), `ask page is missing ${needle}`);
  }
});
