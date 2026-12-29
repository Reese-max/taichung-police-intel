import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, chatEmptyRetrySuggestions } from "../lib/national-chat.js";

const EXPECTED = ["警政署法規命令", "警政署新聞稿", "政府採購"]
  .map(label => ({ label, question: CHAT_STARTER_QUESTIONS.find(i => i.label === label).question }));

test("chatEmptyRetrySuggestions suggests other official sources for keyword-less 立法院 kinds", () => {
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "ly_bill" }, records: [] }), EXPECTED);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "ly_interp" }, records: [] }), EXPECTED);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { q: "   ", kind: "ly_bill" }, records: [] }), EXPECTED);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "ly_bill", jurisdiction: "立法院", from: "2020-01-01", to: "2020-01-31" }, records: [] }), EXPECTED);
});

test("chatEmptyRetrySuggestions drops 立法院 suggestions that were just asked", () => {
  const data = { filters: { kind: "ly_bill" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions(EXPECTED[1].question, data), [EXPECTED[0], EXPECTED[2]]);
  assert.deepEqual(chatEmptyRetrySuggestions("別的問題", { ...data, standalone_question: EXPECTED[0].question }), [EXPECTED[1], EXPECTED[2]]);
});

test("chatEmptyRetrySuggestions 立法院 suggestions only carry label and question and do not mutate data", () => {
  const data = { filters: { kind: "ly_bill" }, records: [] };
  const before = structuredClone(data);
  const suggestions = chatEmptyRetrySuggestions("問題", data);
  assert.ok(suggestions.length > 0);
  for (const item of suggestions) {
    assert.deepEqual(Object.keys(item).sort(), ["label", "question"]);
  }
  assert.deepEqual(data, before);
});

test("chatEmptyRetrySuggestions stays empty for other kinds, empty filters and non-empty records", () => {
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "tender" }, records: [] }), []);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: {}, records: [] }), []);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { kind: "ly_bill" }, records: [{ id: 1, kind: "ly_bill" }] }), []);
});

test("chatEmptyRetrySuggestions keeps the keyword path unchanged for 立法院 kinds", () => {
  const suggestions = chatEmptyRetrySuggestions("問題", { filters: { q: "詐騙", kind: "ly_bill" }, records: [] });
  assert.ok(!suggestions.some(item => item.label === "立法院議案"));
  assert.ok(suggestions.some(item => item.label === "警政署新聞稿" && item.question === "警政署有哪些和詐騙相關的新聞稿？"));
});
