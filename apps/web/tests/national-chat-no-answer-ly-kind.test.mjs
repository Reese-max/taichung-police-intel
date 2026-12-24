import assert from "node:assert/strict";
import test from "node:test";
import { chatNoAnswerMessage } from "../lib/national-chat.js";

test("chatNoAnswerMessage suggests dropping the type limit for ly_bill", () => {
  const data = {
    filters: { q: "詐騙", kind: "ly_bill" },
    records: [],
  };
  const message = chatNoAnswerMessage(data);
  assert.equal(
    message,
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：關鍵字「詐騙」、類型：立法院議案。可以換個關鍵字或不限資料類型再問一次。",
  );
  assert.ok(!message.includes("縣市再問"));
});

test("chatNoAnswerMessage suggests dropping the type limit for ly_interp even with jurisdiction and date", () => {
  const data = {
    filters: { q: "警械", jurisdiction: "立法院", kind: "ly_interp", from: "2026-01-01" },
    records: [],
  };
  const message = chatNoAnswerMessage(data);
  assert.equal(
    message,
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：關鍵字「警械」、縣市／機關：立法院、類型：立法院質詢、日期：2026-01-01～不限。可以換個關鍵字、放寬日期或不限資料類型再問一次。",
  );
  assert.ok(!message.includes("縣市再問"));
});

test("chatNoAnswerMessage suggests dropping the type limit for ly_bill without a keyword", () => {
  const data = {
    filters: { kind: "ly_bill" },
    records: [],
  };
  const message = chatNoAnswerMessage(data);
  assert.equal(
    message,
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：類型：立法院議案。可以加上關鍵字或不限資料類型再問一次。",
  );
  assert.ok(!message.includes("縣市再問"));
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

test("chatNoAnswerMessage keeps the matched-records wording for ly kinds", () => {
  const data = {
    filters: { q: "詐騙", kind: "ly_bill" },
    records: [{ id: 1 }],
  };
  assert.equal(
    chatNoAnswerMessage(data),
    "找到 1 筆符合條件（關鍵字「詐騙」、類型：立法院議案）的紀錄，但沒有能直接回答這個問題的內容；請換個問法再問一次。",
  );
});
