import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, chatFollowUpSuggestions } from "../lib/national-chat.js";

const starter = label => CHAT_STARTER_QUESTIONS.find(item => item.label === label);
const STATS = { label: "警政統計", question: starter("警政統計").question };
const FRAUD = { label: "打詐成效", question: starter("打詐成效").question };
const PRESS = { label: "警政署新聞稿", question: starter("警政署新聞稿").question };
const DATASET = { label: "開放資料集", question: starter("開放資料集").question };

test("chatFollowUpSuggestions offers national follow-ups after 警政統計 answers", () => {
  const data = {
    filters: { kind: "stats_bulletin" },
    records: [{ id: 1, kind: "stats_bulletin", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions(STATS.question, data), [FRAUD, PRESS, DATASET]);
});

test("chatFollowUpSuggestions offers national follow-ups after 警政署新聞稿 answers", () => {
  const data = {
    filters: {},
    records: [
      { id: 1, kind: "police_press_release", jurisdiction: "全國" },
      { id: 2, kind: "police_press_release", jurisdiction: "全國" },
    ],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [STATS, FRAUD, DATASET]);
});

test("chatFollowUpSuggestions offers national follow-ups after 打詐成效 answers", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "fraud_statistic", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [STATS, PRESS, DATASET]);
});

test("chatFollowUpSuggestions keeps all three national follow-ups after dataset answers", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "dataset", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [STATS, FRAUD, PRESS]);
});

test("chatFollowUpSuggestions keeps all three for mixed national kinds and drops the asked one", () => {
  const data = {
    filters: {},
    records: [
      { id: 1, kind: "stats_bulletin", jurisdiction: "全國" },
      { id: 2, kind: "police_press_release", jurisdiction: "全國" },
    ],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [STATS, FRAUD, PRESS]);
  assert.deepEqual(chatFollowUpSuggestions("問題", { ...data, standalone_question: FRAUD.question }), [STATS, PRESS, DATASET]);
});

test("chatFollowUpSuggestions treats a whitespace-only keyword as no keyword", () => {
  const data = {
    filters: { q: "   " },
    records: [{ id: 1, kind: "stats_bulletin", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions(STATS.question, data), [FRAUD, PRESS, DATASET]);
});

test("chatFollowUpSuggestions still returns empty without national kinds or records", () => {
  assert.deepEqual(chatFollowUpSuggestions("問題", {
    filters: {},
    records: [{ id: 1, kind: "unknown", jurisdiction: "全國" }],
  }), []);
  assert.deepEqual(chatFollowUpSuggestions("問題", { filters: {}, records: [] }), []);
});

test("chatFollowUpSuggestions does not mutate the response data for national follow-ups", () => {
  const data = {
    filters: { kind: "stats_bulletin" },
    records: [{ id: 1, kind: "stats_bulletin", jurisdiction: "全國" }],
  };
  const before = structuredClone(data);
  chatFollowUpSuggestions("問題", data);
  assert.deepEqual(data, before);
});
