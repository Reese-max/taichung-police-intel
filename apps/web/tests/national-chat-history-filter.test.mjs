import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { filterConversations } from "../lib/national-chat-store.js";

const pageSource = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

function ids(conversations) {
  return conversations.map(entry => entry.id);
}

const list = [
  { id: "a", title: "臺中市詐騙質詢", updatedAt: 3, turns: [{ question: "臺中市詐騙質詢", status: "done" }, { question: "那高雄呢？", status: "done" }] },
  { id: "b", title: "立法院 ABC 議案", updatedAt: 2, turns: [{ question: "立法院 ABC 議案", status: "done" }] },
  { id: "c", title: "監視器採購", updatedAt: 1 },
];

test("empty and whitespace queries keep every object in original order", () => {
  assert.deepEqual(ids(filterConversations(list, "")), ["a", "b", "c"]);
  assert.deepEqual(ids(filterConversations(list, "   ")), ["a", "b", "c"]);
  assert.deepEqual(ids(filterConversations(list, undefined)), ["a", "b", "c"]);
});

test("台 and 臺 match each other", () => {
  assert.deepEqual(ids(filterConversations(list, "台中")), ["a"]);
  assert.deepEqual(ids(filterConversations(list, "臺中")), ["a"]);
});

test("later turn questions are searched, not only titles", () => {
  assert.deepEqual(ids(filterConversations(list, "高雄")), ["a"]);
});

test("matching is case-insensitive", () => {
  assert.deepEqual(ids(filterConversations(list, "abc")), ["b"]);
});

test("entries without turns match by title", () => {
  assert.deepEqual(ids(filterConversations(list, "監視器")), ["c"]);
});

test("no match returns an empty array", () => {
  assert.deepEqual(filterConversations(list, "不存在"), []);
});

test("non-array input and null entries are handled", () => {
  assert.deepEqual(filterConversations(null, "x"), []);
  assert.deepEqual(filterConversations("x", "x"), []);
  assert.deepEqual(ids(filterConversations([null, list[0]], "")), ["a"]);
});

test("input array and entries are not mutated", () => {
  const before = list.slice();
  filterConversations(list, "高雄");
  filterConversations(list, "");
  assert.equal(list.length, before.length);
  list.forEach((entry, index) => assert.equal(entry, before[index]));
});

test("page source wires the search filter into the history drawer", () => {
  assert.match(pageSource, /filterConversations\(conversations, historyQuery\)/);
  assert.ok(pageSource.includes("id='national-chat-history-search'"));
  assert.ok(pageSource.includes("搜尋對話紀錄"));
  assert.ok(pageSource.includes("沒有符合的對話。"));
  assert.ok(pageSource.includes("conversationFocusAfterDelete(visibleConversations, id)"));
  assert.ok(pageSource.includes("input:not([disabled])"));
});
