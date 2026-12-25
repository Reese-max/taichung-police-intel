import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, chatFollowUpSuggestions } from "../lib/national-chat.js";

const starter = label => CHAT_STARTER_QUESTIONS.find(item => item.label === label);
const LAW = { label: "警政署法規命令", question: starter("警政署法規命令").question };
const LY = { label: "立法院議案", question: starter("立法院議案").question };
const PRESS = { label: "警政署新聞稿", question: starter("警政署新聞稿").question };
const STATS = { label: "警政統計", question: starter("警政統計").question };
const FRAUD = { label: "打詐成效", question: starter("打詐成效").question };

test("chatFollowUpSuggestions offers follow-ups after keyword-less 大法官解釋 answers", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "constitutional_interpretation", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [LAW, LY, PRESS]);
});

test("chatFollowUpSuggestions offers 大法官解釋 follow-ups when keyword is whitespace only", () => {
  const data = {
    filters: { q: "   " },
    records: [{ id: 1, kind: "constitutional_interpretation", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [LAW, LY, PRESS]);
});

test("chatFollowUpSuggestions drops 大法官解釋 follow-ups already asked", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "constitutional_interpretation", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions(LY.question, data), [LAW, PRESS]);
  assert.deepEqual(chatFollowUpSuggestions("問題", { ...data, standalone_question: PRESS.question }), [LAW, LY]);
});

test("chatFollowUpSuggestions keeps national follow-ups for mixed 大法官解釋 and national records", () => {
  const data = {
    filters: {},
    records: [
      { id: 1, kind: "constitutional_interpretation", jurisdiction: "全國" },
      { id: 2, kind: "stats_bulletin", jurisdiction: "全國" },
    ],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [STATS, FRAUD, PRESS]);
});

test("chatFollowUpSuggestions offers follow-ups for mixed 憲法法庭判決 and 大法官解釋 records", () => {
  const data = {
    filters: {},
    records: [
      { id: 1, kind: "constitutional_judgment", jurisdiction: "全國" },
      { id: 2, kind: "constitutional_interpretation", jurisdiction: "全國" },
    ],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [LAW, LY, PRESS]);
});

test("chatFollowUpSuggestions keeps the keyword branch for 大法官解釋 records", () => {
  const data = {
    filters: { q: "臨檢" },
    records: [{ id: 1, kind: "constitutional_interpretation", jurisdiction: "全國" }],
  };
  const suggestions = chatFollowUpSuggestions("問題", data);
  assert.ok(suggestions.length > 0);
  assert.equal(suggestions[0].label, "議會質詢");
});

test("chatFollowUpSuggestions does not mutate the response data for 大法官解釋 follow-ups", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "constitutional_interpretation", jurisdiction: "全國" }],
  };
  const before = structuredClone(data);
  chatFollowUpSuggestions("問題", data);
  assert.deepEqual(data, before);
});
