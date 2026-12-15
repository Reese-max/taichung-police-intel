import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, chatFollowUpSuggestions } from "../lib/national-chat.js";

const starter = label => CHAT_STARTER_QUESTIONS.find(item => item.label === label);
const LAW = { label: "警政署法規命令", question: starter("警政署法規命令").question };
const LY = { label: "立法院議案", question: starter("立法院議案").question };
const PRESS = { label: "警政署新聞稿", question: starter("警政署新聞稿").question };
const PROCUREMENT = { label: "政府採購", question: starter("政府採購").question };

test("chatFollowUpSuggestions offers national follow-ups after keyword-less 政府採購 tender answers", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "tender", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [LAW, LY, PRESS]);
});

test("chatFollowUpSuggestions offers national follow-ups after keyword-less 政府採購 award answers", () => {
  const data = {
    filters: { q: "   " },
    records: [{ id: 1, kind: "award", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [LAW, LY, PRESS]);
});

test("chatFollowUpSuggestions drops 政府採購 follow-ups already asked", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "tender", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", { ...data, standalone_question: PRESS.question }), [LAW, LY]);
  assert.deepEqual(chatFollowUpSuggestions(LAW.question, data), [LY, PRESS]);
});

test("chatFollowUpSuggestions keeps 立法院 follow-ups for mixed 立法院 and procurement records", () => {
  const data = {
    filters: {},
    records: [
      { id: 1, kind: "ly_bill", jurisdiction: "立法院" },
      { id: 2, kind: "tender", jurisdiction: "全國" },
    ],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), [LAW, PRESS, PROCUREMENT]);
});

test("chatFollowUpSuggestions still returns empty for records of unrecognised kinds", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "unknown", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("問題", data), []);
});

test("chatFollowUpSuggestions does not mutate the response data for 政府採購 follow-ups", () => {
  const data = {
    filters: {},
    records: [{ id: 1, kind: "tender", jurisdiction: "全國" }],
  };
  const before = structuredClone(data);
  chatFollowUpSuggestions("問題", data);
  assert.deepEqual(data, before);
});
