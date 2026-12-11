import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatPendingStatus } from "../lib/national-chat.js";

test("chatPendingStatus shows the querying step under 8 seconds", () => {
  assert.equal(chatPendingStatus(0), "正在查詢官方紀錄並整理回答…已等待 0 秒");
  assert.equal(chatPendingStatus(3999), "正在查詢官方紀錄並整理回答…已等待 3 秒");
});

test("chatPendingStatus shows the slow-response step from 8 seconds", () => {
  assert.equal(chatPendingStatus(8000), "回應較慢，仍在等待…已等待 8 秒");
});

test("chatPendingStatus normalizes invalid input to zero seconds", () => {
  for (const value of [-5, NaN, undefined]) {
    assert.equal(chatPendingStatus(value), "正在查詢官方紀錄並整理回答…已等待 0 秒");
  }
});

test("ask page renders the pending status with a ticking clock", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  for (const needle of [
    "chatPendingStatus(now - turn.id)",
    "setInterval(",
    "clearInterval(",
    'role="status"',
  ]) {
    assert.ok(page.includes(needle), `ask page is missing ${needle}`);
  }
  assert.ok(!page.includes("查詢中…"));
  assert.ok(!page.includes("dangerouslySetInnerHTML"));
});
