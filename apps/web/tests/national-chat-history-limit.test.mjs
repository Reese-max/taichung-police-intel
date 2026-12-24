import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { conversationLimitNote } from "../lib/national-chat-store.js";

test("conversationLimitNote returns empty string for non-array input", () => {
  for (const value of [undefined, null, {}, "x"]) {
    assert.equal(conversationLimitNote(value), "", `expected "" for ${String(value)}`);
  }
});

test("conversationLimitNote returns empty string when there are no valid conversations", () => {
  assert.equal(conversationLimitNote([]), "");
  assert.equal(conversationLimitNote([null, {}, { id: 1 }]), "");
});

test("conversationLimitNote reports count and limit below the cap", () => {
  const conversations = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.equal(conversationLimitNote(conversations), "這個瀏覽器已存 3 段對話，最多保留 30 段，超過時會自動刪除最舊的對話。");
});

test("conversationLimitNote only counts entries with a string id", () => {
  const note = conversationLimitNote([{ id: "a" }, null, { id: "b" }]);
  assert.ok(note.includes("已存 2 段"));
});

test("conversationLimitNote warns when the cap is reached or exceeded", () => {
  const full = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}` }));
  const over = [...full, { id: "extra" }];
  const expected = "已存滿 30 段對話，再開始新的對話時會自動刪除最舊的一段。";
  assert.equal(conversationLimitNote(full), expected);
  assert.equal(conversationLimitNote(over), expected);
});

test("conversationLimitNote honors a custom max and falls back on invalid max", () => {
  const two = [{ id: "a" }, { id: "b" }];
  assert.equal(conversationLimitNote(two, 2), "已存滿 2 段對話，再開始新的對話時會自動刪除最舊的一段。");
  assert.equal(conversationLimitNote(two, 0), "這個瀏覽器已存 2 段對話，最多保留 30 段，超過時會自動刪除最舊的對話。");
});

test("ask page renders the conversation limit note in the history drawer", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  assert.ok(page.includes("conversationLimitNote(conversations)"));
  assert.ok(page.includes("national-chat-history-limit"));
  const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");
  assert.ok(css.includes(".national-chat-history-limit"));
});
