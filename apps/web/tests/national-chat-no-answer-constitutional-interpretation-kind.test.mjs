import assert from "node:assert/strict";
import test from "node:test";
import { chatNoAnswerMessage } from "../lib/national-chat.js";

test("chatNoAnswerMessage suggests dropping the type limit for constitutional_interpretation", () => {
  const data = {
    filters: { q: "臨檢", kind: "constitutional_interpretation" },
    records: [],
  };
  const message = chatNoAnswerMessage(data);
  assert.equal(
    message,
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：關鍵字「臨檢」、類型：大法官解釋。可以換個關鍵字或不限資料類型再問一次。",
  );
  assert.ok(!message.includes("縣市再問"));
});

test("chatNoAnswerMessage suggests dropping the type limit for constitutional_interpretation without a keyword", () => {
  const data = {
    filters: { kind: "constitutional_interpretation" },
    records: [],
  };
  const message = chatNoAnswerMessage(data);
  assert.equal(
    message,
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：類型：大法官解釋。可以加上關鍵字或不限資料類型再問一次。",
  );
});

test("chatNoAnswerMessage suggests dropping the type limit for constitutional_interpretation with a date filter", () => {
  const data = {
    filters: { q: "集會遊行", kind: "constitutional_interpretation", from: "1998-01-01" },
    records: [],
  };
  const message = chatNoAnswerMessage(data);
  assert.equal(
    message,
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：關鍵字「集會遊行」、類型：大法官解釋、日期：1998-01-01～不限。可以換個關鍵字、放寬日期或不限資料類型再問一次。",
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

test("chatNoAnswerMessage keeps the matched-records wording for constitutional_interpretation", () => {
  const data = {
    filters: { q: "臨檢", kind: "constitutional_interpretation" },
    records: [{ id: 1 }],
  };
  assert.equal(
    chatNoAnswerMessage(data),
    "找到 1 筆符合條件（關鍵字「臨檢」、類型：大法官解釋）的紀錄，但沒有能直接回答這個問題的內容；請換個問法再問一次。",
  );
});
