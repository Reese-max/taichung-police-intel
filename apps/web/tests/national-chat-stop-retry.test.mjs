import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { CHAT_STOPPED_MESSAGE, chatErrorMessage, retryTarget } from "../lib/national-chat.js";

test("chatErrorMessage maps AbortError to the stopped message", () => {
  assert.equal(chatErrorMessage({ name: "AbortError" }), CHAT_STOPPED_MESSAGE);
  assert.ok(CHAT_STOPPED_MESSAGE.includes("已停止"));
  assert.ok(CHAT_STOPPED_MESSAGE.includes("重試"));
});

test("chatErrorMessage keeps the existing error mapping", () => {
  assert.equal(chatErrorMessage({ name: "TimeoutError" }), "查詢逾時，請稍後再試。");
  assert.equal(chatErrorMessage({ status: 429 }), "查詢次數過多，請稍候再試。");
  assert.equal(chatErrorMessage(null), "全國查詢服務發生錯誤，請稍後再試。");
});

test("retryTarget returns the question and remaining turns only for a last error turn", () => {
  const turns = [{ id: 1, question: "Q1", status: "done" }, { id: 2, question: " Q2 ", status: "error" }];
  const result = retryTarget(turns, 2);
  assert.deepEqual(result, { question: "Q2", turns: [turns[0]] });
  assert.equal(result.turns[0], turns[0]);
  assert.equal(turns.length, 2);
  assert.equal(retryTarget(turns, 1), null);
  assert.equal(retryTarget([{ id: 3, question: "Q", status: "done" }], 3), null);
  assert.equal(retryTarget([{ id: 4, question: "  ", status: "error" }], 4), null);
  assert.equal(retryTarget(turns, 99), null);
  assert.equal(retryTarget(null, 2), null);
});

test("ask page wires stop and retry without raw HTML injection", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  for (const needle of [
    "new AbortController()",
    "AbortSignal.any(",
    ".abort()",
    "chatErrorMessage(reason)",
    "retryTarget(turns, id)",
    ">停止</button>",
    ">重試</button>",
  ]) {
    assert.ok(page.includes(needle), `ask page is missing ${needle}`);
  }
  assert.ok(!page.includes("dangerouslySetInnerHTML"));
});
