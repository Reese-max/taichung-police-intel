import assert from "node:assert/strict";
import test from "node:test";
import { chatConversationCopyText } from "../lib/national-chat-export.js";
import { chatNoAnswerMessage, CHAT_NO_ANSWER_FALLBACK } from "../lib/national-chat.js";

const ANSWERED_TURN = {
  id: 1,
  question: "臺中市議員問過酒駕嗎？",
  status: "done",
  error: "",
  data: {
    answer: { sentences: [{ text: "有，議員曾質詢酒駕取締。", record_ids: [1] }] },
    records: [{ id: 1, title: "酒駕質詢", event_date: "2025-03-04", official_url: "https://example.gov.tw/a" }],
  },
};

test("chatConversationCopyText explains what was searched for an unanswered turn with filters", () => {
  const data = {
    answer: null,
    records: [],
    filters: { q: "詐騙", jurisdiction: "臺中市", kind: "", from: "", to: "" },
  };
  const turn = { id: 2, question: "臺中市詐騙質詢", status: "done", error: "", data };
  const result = chatConversationCopyText([ANSWERED_TURN, turn]);
  const message = chatNoAnswerMessage(data);
  assert.ok(result.includes(message));
  assert.ok(result.indexOf(message) > result.indexOf("問題：臺中市詐騙質詢"));
  assert.ok(message.includes("關鍵字「詐騙」"));
  assert.ok(message.includes("臺中市"));
  assert.ok(!result.includes("查不到可直接回答的官方紀錄。"));
});

test("chatConversationCopyText uses the fallback message for an unanswered turn without filters", () => {
  const turn = { id: 2, question: "查不到的問題", status: "done", error: "", data: { answer: null, records: [] } };
  const result = chatConversationCopyText([ANSWERED_TURN, turn]);
  assert.ok(result.includes(CHAT_NO_ANSWER_FALLBACK));
});

test("chatConversationCopyText reports matched records for an unanswered turn that still has records", () => {
  const data = {
    answer: { sentences: [] },
    records: [{ id: 9, title: "x" }],
    filters: { q: "詐騙", jurisdiction: "", kind: "", from: "", to: "" },
  };
  const turn = { id: 2, question: "只有紀錄沒有答案", status: "done", error: "", data };
  const result = chatConversationCopyText([ANSWERED_TURN, turn]);
  const message = chatNoAnswerMessage(data);
  assert.ok(message.startsWith("找到 1 筆符合條件"));
  assert.ok(result.includes(message));
});

test("chatConversationCopyText still returns empty when every done turn is unanswered", () => {
  const turns = [
    { id: 1, question: "查不到的問題", status: "done", error: "", data: { answer: null, records: [] } },
    { id: 2, question: "也查不到", status: "done", error: "", data: { answer: { sentences: [] }, records: [] } },
  ];
  assert.equal(chatConversationCopyText(turns), "");
});
