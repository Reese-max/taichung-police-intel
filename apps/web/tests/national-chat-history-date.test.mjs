import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { conversationDateLabel } from "../lib/national-chat-store.js";

test("conversationDateLabel formats Taiwan time as M/D HH:mm", () => {
  assert.equal(conversationDateLabel(Date.UTC(2026, 11, 11, 6, 5)), "12/11 14:05");
  assert.equal(conversationDateLabel(Date.UTC(2026, 11, 31, 16, 0)), "1/1 00:00");
  assert.equal(conversationDateLabel(Date.UTC(2026, 2, 4, 1, 7)), "3/4 09:07");
});

test("conversationDateLabel returns empty string for invalid input", () => {
  for (const value of [undefined, null, NaN, Infinity, "1765433100000", 8.64e15 + 1]) {
    assert.equal(conversationDateLabel(value), "", `expected "" for ${String(value)}`);
  }
});

test("ask page renders the conversation date in the history list", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  assert.ok(page.includes("conversationDateLabel(item.updatedAt)"));
  assert.ok(page.includes("national-chat-history-date"));
  const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");
  assert.ok(css.includes(".national-chat-history-date"));
});
