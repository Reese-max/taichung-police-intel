import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, chatFollowUpSuggestions } from "../lib/national-chat.js";

const starter = label => CHAT_STARTER_QUESTIONS.find(item => item.label === label);
const PRESS = { label: "警政署新聞稿", question: starter("警政署新聞稿").question };
const FRAUD = { label: "打詐成效", question: starter("打詐成效").question };
const STATS = { label: "警政統計", question: starter("警政統計").question };

test("chatFollowUpSuggestions offers follow-ups after keyword-less 刑事局破案快訊 answers", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "cib_case_news", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("刑事局破案快訊有哪些？", data), [PRESS, FRAUD, STATS]);
});

test("chatFollowUpSuggestions offers 刑事局破案快訊 follow-ups when keyword is whitespace only", () => {
  const data = {
    filters: { q: "   " },
    records: [{ id: 1, kind: "cib_case_news", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("刑事局破案快訊有哪些？", data), [PRESS, FRAUD, STATS]);
});

test("chatFollowUpSuggestions drops 刑事局破案快訊 follow-ups already asked", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "cib_case_news", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions(FRAUD.question, data), [PRESS, STATS]);
  assert.deepEqual(chatFollowUpSuggestions("問題", { ...data, standalone_question: PRESS.question }), [FRAUD, STATS]);
});

test("chatFollowUpSuggestions keeps national follow-ups for mixed 刑事局破案快訊 and national records", () => {
  const data = {
    filters: {},
    records: [
      { id: 1, kind: "cib_case_news", jurisdiction: "全國" },
      { id: 2, kind: "stats_bulletin", jurisdiction: "全國" },
    ],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [STATS, FRAUD, PRESS]);
});

test("chatFollowUpSuggestions keeps the keyword branch for 刑事局破案快訊 records", () => {
  const data = {
    filters: { q: "詐騙" },
    records: [{ id: 1, kind: "cib_case_news", jurisdiction: "全國" }],
  };
  const suggestions = chatFollowUpSuggestions("問題", data);
  assert.ok(suggestions.length > 0);
  assert.equal(suggestions[0].label, "議會質詢");
});

test("chatFollowUpSuggestions returns no follow-ups for unrelated keyword-less kinds", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "traffic_event", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), []);
});

test("chatFollowUpSuggestions does not mutate the response data for 刑事局破案快訊 follow-ups", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "cib_case_news", jurisdiction: "全國" }],
  };
  const before = structuredClone(data);
  chatFollowUpSuggestions("刑事局破案快訊有哪些？", data);
  assert.deepEqual(data, before);
});
