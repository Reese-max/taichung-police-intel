import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { CHAT_ASK_TIMEOUT_MS, chatPendingStatus } from "../lib/national-chat.js";

test("CHAT_ASK_TIMEOUT_MS is 30 seconds", () => {
  assert.equal(CHAT_ASK_TIMEOUT_MS, 30000);
});

test("ask chat page waits with CHAT_ASK_TIMEOUT_MS instead of 12 seconds", async () => {
  const source = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  assert.ok(source.includes("AbortSignal.timeout(CHAT_ASK_TIMEOUT_MS)"));
  assert.ok(!source.includes("AbortSignal.timeout(12000)"));
});

test("national page uses CHAT_ASK_TIMEOUT_MS for ask but keeps 12 s search timeout", async () => {
  const source = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
  assert.equal(source.split("AbortSignal.timeout(CHAT_ASK_TIMEOUT_MS)").length - 1, 1);
  assert.equal(source.split("AbortSignal.timeout(12000)").length - 1, 1);
});

test("chatPendingStatus still reports waiting past the old 12 s limit", () => {
  const status = chatPendingStatus(20000);
  assert.ok(status.includes("仍在等待"));
  assert.ok(status.includes("20 秒"));
});
