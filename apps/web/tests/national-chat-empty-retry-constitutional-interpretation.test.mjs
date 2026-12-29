import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, chatEmptyRetrySuggestions } from "../lib/national-chat.js";

const EXPECTED = ["警政署法規命令", "立法院議案", "警政署新聞稿"]
  .map(label => ({ label, question: CHAT_STARTER_QUESTIONS.find(i => i.label === label).question }));

test("chatEmptyRetrySuggestions suggests other official sources for keyword-less 大法官解釋", () => {
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "constitutional_interpretation" }, records: [] }), EXPECTED);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "constitutional_interpretation", q: "   " }, records: [] }), EXPECTED);
});

test("chatEmptyRetrySuggestions drops 大法官解釋 suggestions that were just asked", () => {
  const data = { filters: { kind: "constitutional_interpretation" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions(EXPECTED[0].question, data), [EXPECTED[1], EXPECTED[2]]);
  assert.deepEqual(chatEmptyRetrySuggestions("別的問題", { ...data, standalone_question: EXPECTED[0].question }), [EXPECTED[1], EXPECTED[2]]);
});

test("chatEmptyRetrySuggestions 大法官解釋 suggestions only carry label and question and do not mutate data", () => {
  const data = { filters: { kind: "constitutional_interpretation" }, records: [] };
  const before = structuredClone(data);
  const suggestions = chatEmptyRetrySuggestions("問題", data);
  assert.ok(suggestions.length > 0);
  for (const item of suggestions) {
    assert.deepEqual(Object.keys(item).sort(), ["label", "question"]);
  }
  assert.deepEqual(data, before);
});

test("chatEmptyRetrySuggestions stays empty for 大法官解釋 with non-empty records", () => {
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "constitutional_interpretation" }, records: [{ id: 1, kind: "constitutional_interpretation" }] }), []);
});

test("chatEmptyRetrySuggestions still suggests other official sources for keyword-less 憲法法庭判決", () => {
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "constitutional_judgment" }, records: [] }), EXPECTED);
});
