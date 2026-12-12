import assert from "node:assert/strict";
import test from "node:test";
import { chatNoAnswerMessage } from "../lib/national-chat.js";

test("chatNoAnswerMessage suggests dropping the type limit for fraud_statistic", () => {
  const data = {
    filters: { q: "詐騙", kind: "fraud_statistic" },
    records: [],
  };
  assert.equal(
    chatNoAnswerMessage(data),
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：關鍵字「詐騙」、類型：打詐執行成效。可以換個關鍵字或不限資料類型再問一次。",
  );
});

test("chatNoAnswerMessage suggests dropping the type limit for stats_bulletin with a date", () => {
  const data = {
    filters: { q: "失蹤", kind: "stats_bulletin", from: "2026-01-01" },
    records: [],
  };
  assert.equal(
    chatNoAnswerMessage(data),
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：關鍵字「失蹤」、類型：警政統計通報、日期：2026-01-01～不限。可以換個關鍵字、放寬日期或不限資料類型再問一次。",
  );
});

test("chatNoAnswerMessage suggests dropping the type limit for police_press_release even with jurisdiction", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "全國", kind: "police_press_release" },
    records: [],
  };
  assert.equal(
    chatNoAnswerMessage(data),
    "本站收錄的官方紀錄中，查不到符合這些條件的紀錄：關鍵字「詐騙」、縣市／機關：全國、類型：警政署新聞稿。可以換個關鍵字或不限資料類型再問一次。",
  );
});

test("chatNoAnswerMessage suggests dropping the type limit for dataset", () => {
  const data = {
    filters: { q: "交通", kind: "dataset" },
    records: [],
  };
  const message = chatNoAnswerMessage(data);
  assert.ok(message.includes("類型：開放資料集"));
  assert.ok(message.includes("不限資料類型"));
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

test("chatNoAnswerMessage keeps the matched-records wording for national-only kinds", () => {
  const data = {
    filters: { q: "詐騙", kind: "fraud_statistic" },
    records: [{ id: 1 }],
  };
  assert.equal(
    chatNoAnswerMessage(data),
    "找到 1 筆符合條件（關鍵字「詐騙」、類型：打詐執行成效）的紀錄，但沒有能直接回答這個問題的內容；請換個問法再問一次。",
  );
});
