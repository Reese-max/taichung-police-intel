import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, chatFollowUpSuggestions, chatEmptyRetrySuggestions } from "../lib/national-chat.js";

const starter = label => CHAT_STARTER_QUESTIONS.find(item => item.label === label);
const STATS = { label: "警政統計", question: starter("警政統計").question };
const FRAUD = { label: "打詐成效", question: starter("打詐成效").question };
const PRESS = { label: "警政署新聞稿", question: starter("警政署新聞稿").question };
const DATASET = { label: "開放資料集", question: starter("開放資料集").question };
const ORDER = { label: "警政署法規命令", question: "警政署最近發布了哪些法規命令？" };
const DRAFT = { label: "法規草案預告", question: "警政署最近預告了哪些法規草案？" };

test("chatFollowUpSuggestions offers the other law kind plus national follow-ups after 法規命令 answers", () => {
  const data = {
    filters: { kind: "police_law_order" },
    records: [{ id: 1, kind: "police_law_order", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions(ORDER.question, data), [DRAFT, STATS, FRAUD]);
});

test("chatFollowUpSuggestions offers the other law kind plus national follow-ups after 法規草案 answers", () => {
  const data = {
    filters: { kind: "police_law_draft" },
    records: [{ id: 1, kind: "police_law_draft", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions(DRAFT.question, data), [ORDER, STATS, FRAUD]);
});

test("chatFollowUpSuggestions keeps national order for mixed law kinds", () => {
  const data = {
    filters: {},
    records: [
      { id: 1, kind: "police_law_order", jurisdiction: "全國" },
      { id: 2, kind: "police_law_draft", jurisdiction: "全國" },
    ],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [STATS, FRAUD, PRESS]);
});

test("chatFollowUpSuggestions keeps existing national order unchanged", () => {
  const data = {
    filters: { kind: "stats_bulletin" },
    records: [{ id: 1, kind: "stats_bulletin", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [FRAUD, PRESS, DATASET]);
});

test("chatEmptyRetrySuggestions suggests the other law kind for law kinds without a keyword", () => {
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "police_law_order" }, records: [] }), [DRAFT, STATS, FRAUD]);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "police_law_draft" }, records: [] }), [ORDER, STATS, FRAUD]);
});

test("chatEmptyRetrySuggestions keeps existing national order unchanged", () => {
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "dataset" }, records: [] }), [STATS, FRAUD, PRESS]);
});

test("law follow-up suggestions only carry label and question", () => {
  const followUps = [
    chatFollowUpSuggestions(ORDER.question, { filters: { kind: "police_law_order" }, records: [{ id: 1, kind: "police_law_order", jurisdiction: "全國" }] }),
    chatFollowUpSuggestions(DRAFT.question, { filters: { kind: "police_law_draft" }, records: [{ id: 1, kind: "police_law_draft", jurisdiction: "全國" }] }),
    chatEmptyRetrySuggestions("問題", { filters: { kind: "police_law_order" }, records: [] }),
    chatEmptyRetrySuggestions("問題", { filters: { kind: "police_law_draft" }, records: [] }),
  ];
  for (const suggestions of followUps) {
    assert.ok(suggestions.length > 0);
    for (const item of suggestions) {
      assert.deepEqual(Object.keys(item).sort(), ["label", "question"]);
    }
  }
});
