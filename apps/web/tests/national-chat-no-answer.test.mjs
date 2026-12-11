import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatNoAnswerMessage, CHAT_NO_ANSWER_FALLBACK } from "../lib/national-chat.js";

const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("chatNoAnswerMessage names the filters that found nothing", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [],
  };
  assert.equal(
    chatNoAnswerMessage(data),
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：關鍵字「詐騙」、縣市／機關：臺中市。可以換個關鍵字或不指定縣市再問一次。",
  );
});

test("chatNoAnswerMessage labels the kind and date range", () => {
  const data = {
    filters: { q: "監視器", kind: "tender", from: "2026-01-01" },
    records: [],
  };
  assert.equal(
    chatNoAnswerMessage(data),
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：關鍵字「監視器」、類型：招標、日期：2026-01-01～不限。可以換個關鍵字、放寬日期或指定縣市再問一次。",
  );
});

test("chatNoAnswerMessage says records matched but none could answer", () => {
  const data = {
    filters: { q: "詐騙" },
    records: [{ id: "a" }, { id: "b" }],
  };
  assert.equal(
    chatNoAnswerMessage(data),
    "找到 2 筆符合條件（關鍵字「詐騙」）的紀錄，但沒有能直接回答這個問題的內容；請換個問法再問一次。",
  );
});

test("chatNoAnswerMessage keeps an unknown kind as-is", () => {
  assert.ok(chatNoAnswerMessage({ filters: { kind: "foo" }, records: [] }).includes("類型：foo"));
});

test("chatNoAnswerMessage falls back without usable filters", () => {
  assert.equal(chatNoAnswerMessage(null), CHAT_NO_ANSWER_FALLBACK);
  assert.equal(chatNoAnswerMessage({}), CHAT_NO_ANSWER_FALLBACK);
  assert.equal(chatNoAnswerMessage({ filters: {} }), CHAT_NO_ANSWER_FALLBACK);
  assert.equal(chatNoAnswerMessage({ filters: { q: "   " }, records: [] }), CHAT_NO_ANSWER_FALLBACK);
  assert.equal(chatNoAnswerMessage({ filters: [] }), CHAT_NO_ANSWER_FALLBACK);
});

test("ask page renders the no-answer message from turn data", () => {
  assert.ok(askPage.includes("chatNoAnswerMessage(turn.data)"));
  assert.ok(!askPage.includes("查不到可直接回答的官方紀錄，請換個關鍵字或指定縣市再問一次"));
});
