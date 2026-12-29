import assert from "node:assert/strict";
import test from "node:test";
import { chatArrivalAnnouncement, chatNoAnswerMessage, CHAT_NO_ANSWER_FALLBACK } from "../lib/national-chat.js";

test("chatNoAnswerMessage suggests adding a keyword when the question had none", () => {
  const data = { filters: { jurisdiction: "臺中市", kind: "council_qa" }, records: [] };
  const expected = "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：縣市／機關：臺中市、類型：議會質詢問答。可以加上關鍵字或不指定縣市再問一次。";
  assert.equal(chatNoAnswerMessage(data), expected);
  assert.equal(chatArrivalAnnouncement(data), expected);
});

test("chatNoAnswerMessage suggests adding a keyword alongside date and kind tips", () => {
  const data = { filters: { kind: "stats_bulletin", from: "2026-01-01" }, records: [] };
  assert.equal(
    chatNoAnswerMessage(data),
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：類型：警政統計通報、日期：2026-01-01～不限。可以加上關鍵字、放寬日期或不限資料類型再問一次。",
  );
});

test("chatNoAnswerMessage treats a whitespace-only keyword as no keyword", () => {
  const data = { filters: { q: "   ", jurisdiction: "高雄市" }, records: [] };
  assert.equal(
    chatNoAnswerMessage(data),
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：縣市／機關：高雄市。可以加上關鍵字或不指定縣市再問一次。",
  );
});

test("chatNoAnswerMessage still suggests changing the keyword when one was given", () => {
  const data = { filters: { q: "詐騙", jurisdiction: "臺中市" }, records: [] };
  assert.equal(
    chatNoAnswerMessage(data),
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：關鍵字「詐騙」、縣市／機關：臺中市。可以換個關鍵字或不指定縣市再問一次。",
  );
});

test("chatNoAnswerMessage falls back when no filters produce a reason", () => {
  assert.equal(chatNoAnswerMessage({ filters: {}, records: [] }), CHAT_NO_ANSWER_FALLBACK);
});

test("chatNoAnswerMessage keeps the matched-records message unchanged", () => {
  const data = { filters: { jurisdiction: "臺中市" }, records: [{ id: 1 }] };
  assert.equal(
    chatNoAnswerMessage(data),
    "找到 1 筆符合條件（縣市／機關：臺中市）的紀錄，但沒有能直接回答這個問題的內容；請換個問法再問一次。",
  );
});
