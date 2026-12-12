import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, chatFollowUpSuggestions, chatEmptyRetrySuggestions } from "../lib/national-chat.js";

const starter = label => CHAT_STARTER_QUESTIONS.find(item => item.label === label);
const STATS = { label: "警政統計", question: starter("警政統計").question };
const FRAUD = { label: "打詐成效", question: starter("打詐成效").question };
const PRESS = { label: "警政署新聞稿", question: starter("警政署新聞稿").question };
const DATASET = { label: "開放資料集", question: starter("開放資料集").question };

test("chatFollowUpSuggestions suggests 開放資料集 after 警政統計 answers", () => {
  const suggestions = chatFollowUpSuggestions(STATS.question, {
    filters: { kind: "stats_bulletin" },
    records: [{ id: 1, kind: "stats_bulletin", jurisdiction: "全國" }],
  });
  assert.deepEqual(suggestions, [FRAUD, PRESS, DATASET]);
  for (const item of suggestions) {
    assert.deepEqual(Object.keys(item).sort(), ["label", "question"]);
  }
});

test("chatFollowUpSuggestions does not suggest 開放資料集 after dataset answers", () => {
  assert.deepEqual(chatFollowUpSuggestions("問題", {
    filters: {},
    records: [{ id: 1, kind: "dataset", jurisdiction: "全國" }],
  }), [STATS, FRAUD, PRESS]);
});

test("chatEmptyRetrySuggestions suggests 開放資料集 for fraud_statistic without a keyword", () => {
  const suggestions = chatEmptyRetrySuggestions("問題", { filters: { kind: "fraud_statistic" }, records: [] });
  assert.deepEqual(suggestions, [STATS, PRESS, DATASET]);
  for (const item of suggestions) {
    assert.deepEqual(Object.keys(item).sort(), ["label", "question"]);
  }
});

test("chatEmptyRetrySuggestions drops the asked 開放資料集 starter question", () => {
  assert.deepEqual(chatEmptyRetrySuggestions(DATASET.question, { filters: { kind: "stats_bulletin" }, records: [] }), [FRAUD, PRESS]);
});

test("chatFollowUpSuggestions suggests 開放資料集 for mixed national kinds when 打詐成效 was asked", () => {
  const data = {
    filters: {},
    records: [
      { id: 1, kind: "stats_bulletin", jurisdiction: "全國" },
      { id: 2, kind: "police_press_release", jurisdiction: "全國" },
    ],
    standalone_question: FRAUD.question,
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [STATS, PRESS, DATASET]);
});
