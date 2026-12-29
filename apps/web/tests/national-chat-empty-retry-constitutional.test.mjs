import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, chatEmptyRetrySuggestions } from "../lib/national-chat.js";

const EXPECTED = ["警政署法規命令", "立法院議案", "警政署新聞稿"]
  .map(label => ({ label, question: CHAT_STARTER_QUESTIONS.find(i => i.label === label).question }));

test("chatEmptyRetrySuggestions suggests other official sources for keyword-less 憲法法庭判決", () => {
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "constitutional_judgment" }, records: [] }), EXPECTED);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { q: "   ", kind: "constitutional_judgment" }, records: [] }), EXPECTED);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "constitutional_judgment", jurisdiction: "全國" }, records: [] }), EXPECTED);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "constitutional_judgment", from: "2020-01-01", to: "2020-01-31" }, records: [] }), EXPECTED);
});

test("chatEmptyRetrySuggestions drops 憲法法庭判決 suggestions that were just asked", () => {
  const data = { filters: { kind: "constitutional_judgment" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions(EXPECTED[1].question, data), [EXPECTED[0], EXPECTED[2]]);
  assert.deepEqual(chatEmptyRetrySuggestions("別的問題", { ...data, standalone_question: EXPECTED[0].question }), [EXPECTED[1], EXPECTED[2]]);
});

test("chatEmptyRetrySuggestions 憲法法庭判決 suggestions only carry label and question and do not mutate data", () => {
  const data = { filters: { kind: "constitutional_judgment" }, records: [] };
  const before = structuredClone(data);
  const suggestions = chatEmptyRetrySuggestions("問題", data);
  assert.ok(suggestions.length > 0);
  for (const item of suggestions) {
    assert.deepEqual(Object.keys(item).sort(), ["label", "question"]);
  }
  assert.deepEqual(data, before);
});

test("chatEmptyRetrySuggestions stays empty for 憲法法庭判決 with non-empty records", () => {
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "constitutional_judgment" }, records: [{ id: 1, kind: "constitutional_judgment" }] }), []);
});

test("chatEmptyRetrySuggestions keeps the keyword path unchanged for 憲法法庭判決", () => {
  const suggestions = chatEmptyRetrySuggestions("問題", { filters: { q: "集會遊行", kind: "constitutional_judgment" }, records: [] });
  assert.ok(suggestions.some(item => item.label === "立法院議案" && item.question === "立法院有哪些和集會遊行相關的議案？"));
  assert.ok(!suggestions.some(item => item.label === "警政署法規命令"));
});
