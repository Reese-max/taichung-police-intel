import assert from "node:assert/strict";
import test from "node:test";
import {
  CHAT_INVALID_QUESTION_MESSAGE,
  CHAT_RESTRICTED_MESSAGE,
  CHAT_STOPPED_MESSAGE,
  chatErrorMessage,
} from "../lib/national-chat.js";
import { errorMessage } from "../lib/national-search.js";

test("chatErrorMessage explains INPUT_RESTRICTED rejections instead of the date-format message", () => {
  const message = chatErrorMessage({ status: 400, code: "INPUT_RESTRICTED" });
  assert.equal(message, CHAT_RESTRICTED_MESSAGE);
  assert.ok(message.includes("個資"));
  assert.ok(!message.includes("YYYY-MM-DD"));
});

test("chatErrorMessage explains invalid questions without mentioning date formats", () => {
  for (const reason of [{ status: 400, code: "INVALID_ARGUMENTS" }, { status: 400 }]) {
    assert.equal(chatErrorMessage(reason), CHAT_INVALID_QUESTION_MESSAGE);
  }
  assert.ok(CHAT_INVALID_QUESTION_MESSAGE.includes("200"));
  assert.ok(!CHAT_INVALID_QUESTION_MESSAGE.includes("YYYY-MM-DD"));
});

test("chatErrorMessage keeps the existing mapping for other failures", () => {
  assert.equal(chatErrorMessage({ name: "AbortError" }), CHAT_STOPPED_MESSAGE);
  assert.equal(chatErrorMessage({ name: "TimeoutError" }), "查詢逾時，請稍後再試。");
  assert.equal(chatErrorMessage({ status: 429 }), "查詢次數過多，請稍候再試。");
  assert.equal(chatErrorMessage({ status: 503 }), errorMessage(503));
  assert.equal(chatErrorMessage(null), "全國查詢服務發生錯誤，請稍後再試。");
});

test("errorMessage keeps the search form's date-format message for status 400", () => {
  assert.ok(errorMessage(400).includes("YYYY-MM-DD"));
});
