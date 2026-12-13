import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { CHAT_EXPORT_HEADER, CHAT_EXPORT_FOOTER, chatConversationCopyText } from "../lib/national-chat-export.js";
import { CHAT_NO_ANSWER_FALLBACK } from "../lib/national-chat.js";

function doneTurn(id, question, answer, records) {
  return { id, question, status: "done", data: { answer, records }, error: "" };
}

test("chatConversationCopyText exports the whole conversation in order", () => {
  const turns = [
    doneTurn(1, "臺中市議員問過酒駕嗎？", { sentences: [{ text: "有，議員曾質詢酒駕取締。", record_ids: [1] }] }, [
      { id: 1, title: "酒駕質詢", event_date: "2025-03-04", official_url: "https://example.gov.tw/a" },
    ]),
    doneTurn(2, "那交通違規的統計呢？", { sentences: [{ text: "有交通違規統計相關紀錄。", record_ids: [2] }] }, [
      { id: 2, title: "交通統計", event_date: "2025-04-05", official_url: "https://example.gov.tw/b" },
    ]),
  ];
  const result = chatConversationCopyText(turns);
  assert.ok(result.startsWith(CHAT_EXPORT_HEADER));
  const first = result.indexOf("【第 1 題】");
  const second = result.indexOf("【第 2 題】");
  assert.ok(first > -1 && second > first);
  const q1 = result.indexOf("問題：臺中市議員問過酒駕嗎？");
  const q2 = result.indexOf("問題：那交通違規的統計呢？");
  assert.ok(q1 > first && q2 > second);
  assert.ok(result.includes("https://example.gov.tw/a"));
  assert.ok(result.includes("https://example.gov.tw/b"));
  assert.equal(result.split(CHAT_EXPORT_FOOTER).length - 1, 1);
  assert.equal(result.split("\n").at(-1), CHAT_EXPORT_FOOTER);
});

test("chatConversationCopyText skips error and loading turns and numbers only included turns", () => {
  const turns = [
    { id: 1, question: "失敗的問題", status: "error", data: null, error: "查詢失敗" },
    { id: 2, question: "等待中的問題", status: "loading", data: null, error: "" },
    doneTurn(3, "有答案的問題", { sentences: [{ text: "答案句。", record_ids: [1] }] }, [
      { id: 1, title: "酒駕質詢", event_date: "2025-03-04", official_url: "https://example.gov.tw/a" },
    ]),
    doneTurn(4, "查不到的問題", null, []),
  ];
  const result = chatConversationCopyText(turns);
  assert.ok(!result.includes("失敗的問題"));
  assert.ok(!result.includes("等待中的問題"));
  assert.ok(result.includes("【第 1 題】"));
  assert.ok(result.includes("【第 2 題】"));
  assert.ok(!result.includes("【第 3 題】"));
  const q2 = result.indexOf("問題：查不到的問題");
  assert.ok(q2 > -1);
  assert.ok(result.indexOf(CHAT_NO_ANSWER_FALLBACK) > q2);
});

test("chatConversationCopyText returns empty text when nothing exportable", () => {
  assert.equal(chatConversationCopyText(null), "");
  assert.equal(chatConversationCopyText({}), "");
  assert.equal(chatConversationCopyText([]), "");
  assert.equal(chatConversationCopyText([
    { id: 1, question: "失敗的問題", status: "error", data: null, error: "查詢失敗" },
  ]), "");
  assert.equal(chatConversationCopyText([
    doneTurn(1, "查不到的問題", null, []),
    doneTurn(2, "也查不到", { sentences: [] }, []),
  ]), "");
});

test("national ask page wires the copy-conversation button", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  assert.ok(page.includes("複製整段對話"));
  assert.ok(page.includes("chatConversationCopyText"));
});
