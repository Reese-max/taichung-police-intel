import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, chatEmptyRetrySuggestions, chatNoAnswerMessage } from "../lib/national-chat.js";

test("chatNoAnswerMessage suggests dropping the type limit for cib_case_news", () => {
  const data = {
    filters: { q: "詐騙", kind: "cib_case_news" },
    records: [],
  };
  const message = chatNoAnswerMessage(data);
  assert.equal(
    message,
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：關鍵字「詐騙」、類型：刑事局破案快訊。可以換個關鍵字或不限資料類型再問一次。",
  );
  assert.ok(!message.includes("縣市再問"));
});

test("chatNoAnswerMessage suggests adding a keyword or dropping the type limit for cib_case_news without a keyword", () => {
  const data = {
    filters: { kind: "cib_case_news" },
    records: [],
  };
  assert.equal(
    chatNoAnswerMessage(data),
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：類型：刑事局破案快訊。可以加上關鍵字或不限資料類型再問一次。",
  );
});

test("chatNoAnswerMessage still suggests a city for other kinds", () => {
  const data = {
    filters: { q: "監視器", kind: "tender" },
    records: [],
  };
  assert.equal(
    chatNoAnswerMessage(data),
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：關鍵字「監視器」、類型：招標。可以換個關鍵字或指定縣市再問一次。",
  );
});

test("chatNoAnswerMessage keeps the matched-records wording for cib_case_news", () => {
  const data = {
    filters: { q: "詐騙", kind: "cib_case_news" },
    records: [{ id: 1 }],
  };
  assert.equal(
    chatNoAnswerMessage(data),
    "找到 1 筆符合條件（關鍵字「詐騙」、類型：刑事局破案快訊）的紀錄，但沒有能直接回答這個問題的內容；請換個問法再問一次。",
  );
});

test("chatEmptyRetrySuggestions suggests the other national sources for cib_case_news without a keyword", () => {
  const expected = ["警政統計", "打詐成效", "警政署新聞稿"].map(label => ({
    label,
    question: CHAT_STARTER_QUESTIONS.find(item => item.label === label).question,
  }));
  assert.deepEqual(
    chatEmptyRetrySuggestions("刑事局破案快訊有哪些？", { filters: { kind: "cib_case_news" }, records: [] }),
    expected,
  );
});

test("chatEmptyRetrySuggestions stays empty for cib_case_news with non-empty results", () => {
  assert.deepEqual(
    chatEmptyRetrySuggestions("刑事局破案快訊有哪些？", { filters: { kind: "cib_case_news" }, records: [{ id: 1 }] }),
    [],
  );
});
