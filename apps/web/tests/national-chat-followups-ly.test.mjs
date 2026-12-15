import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, chatFollowUpSuggestions } from "../lib/national-chat.js";

const starter = label => CHAT_STARTER_QUESTIONS.find(item => item.label === label);
const LAW = { label: "警政署法規命令", question: starter("警政署法規命令").question };
const PRESS = { label: "警政署新聞稿", question: starter("警政署新聞稿").question };
const PROCUREMENT = { label: "政府採購", question: starter("政府採購").question };
const STATS = { label: "警政統計", question: starter("警政統計").question };
const FRAUD = { label: "打詐成效", question: starter("打詐成效").question };

test("chatFollowUpSuggestions offers national follow-ups after keyword-less 立法院議案 answers", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "ly_bill", jurisdiction: "立法院" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [LAW, PRESS, PROCUREMENT]);
});

test("chatFollowUpSuggestions offers national follow-ups after keyword-less 立法院質詢 answers", () => {
  const data = {
    filters: { q: "   " },
    records: [{ id: 1, kind: "ly_interp", jurisdiction: "立法院" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [LAW, PRESS, PROCUREMENT]);
});

test("chatFollowUpSuggestions drops 立法院 follow-ups already asked", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "ly_bill", jurisdiction: "立法院" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", { ...data, standalone_question: PRESS.question }), [LAW, PROCUREMENT]);
  assert.deepEqual(chatFollowUpSuggestions(LAW.question, data), [PRESS, PROCUREMENT]);
});

test("chatFollowUpSuggestions keeps national follow-ups for mixed 立法院 and national records", () => {
  const data = {
    filters: {},
    records: [
      { id: 1, kind: "ly_bill", jurisdiction: "立法院" },
      { id: 2, kind: "stats_bulletin", jurisdiction: "全國" },
    ],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [STATS, FRAUD, PRESS]);
});

test("chatFollowUpSuggestions still returns empty for records of unrecognised kinds", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "unknown", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), []);
});

test("chatFollowUpSuggestions does not mutate the response data for 立法院 follow-ups", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "ly_bill", jurisdiction: "立法院" }],
  };
  const before = structuredClone(data);
  chatFollowUpSuggestions("問題", data);
  assert.deepEqual(data, before);
});
