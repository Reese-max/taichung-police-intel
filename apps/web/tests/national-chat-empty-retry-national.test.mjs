import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, chatEmptyRetrySuggestions } from "../lib/national-chat.js";

const starter = label => CHAT_STARTER_QUESTIONS.find(i => i.label === label);
const STATS = { label: "警政統計", question: starter("警政統計").question };
const FRAUD = { label: "打詐成效", question: starter("打詐成效").question };
const PRESS = { label: "警政署新聞稿", question: starter("警政署新聞稿").question };
const DATASET = { label: "開放資料集", question: starter("開放資料集").question };

test("chatEmptyRetrySuggestions suggests the other national datasets for national-only kinds without a keyword", () => {
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "stats_bulletin" }, records: [] }), [FRAUD, PRESS, DATASET]);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "fraud_statistic" }, records: [] }), [STATS, PRESS, DATASET]);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "police_press_release" }, records: [] }), [STATS, FRAUD, DATASET]);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "dataset" }, records: [] }), [STATS, FRAUD, PRESS]);
});

test("chatEmptyRetrySuggestions treats a whitespace keyword as no keyword", () => {
  const data = { filters: { q: "   ", kind: "stats_bulletin" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("問題", data), [FRAUD, PRESS, DATASET]);
});

test("chatEmptyRetrySuggestions drops national suggestions that were just asked", () => {
  const data = { filters: { kind: "dataset" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions(FRAUD.question, data), [STATS, PRESS]);
  assert.deepEqual(chatEmptyRetrySuggestions("別的問題", { ...data, standalone_question: FRAUD.question }), [STATS, PRESS]);
});

test("chatEmptyRetrySuggestions stays empty without a keyword for other kinds or non-empty results", () => {
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "tender" }, records: [] }), []);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: {}, records: [] }), []);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "dataset" }, records: [{ id: 1, kind: "dataset" }] }), []);
});

test("chatEmptyRetrySuggestions keeps the keyword path unchanged", () => {
  const data = { filters: { q: "詐騙", kind: "police_press_release" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("問題", data), [
    { label: "立法院議案", question: "立法院有哪些和詐騙相關的議案？" },
  ]);
});

test("chatEmptyRetrySuggestions national suggestions only carry label and question", () => {
  const suggestions = chatEmptyRetrySuggestions("問題", { filters: { kind: "dataset" }, records: [] });
  assert.ok(suggestions.length > 0);
  for (const item of suggestions) {
    assert.deepEqual(Object.keys(item).sort(), ["label", "question"]);
  }
});

test("chatEmptyRetrySuggestions does not mutate data for national-only kinds", () => {
  const data = { filters: { kind: "dataset" }, records: [] };
  const before = structuredClone(data);
  chatEmptyRetrySuggestions("問題", data);
  assert.deepEqual(data, before);
});
