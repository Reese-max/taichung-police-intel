import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, chatEmptyRetrySuggestions } from "../lib/national-chat.js";

const KEYWORDLESS = { label: "不限關鍵字", question: "大法官最近有哪些解釋？" };
const JUDGMENT = { label: "憲法法庭判決", question: "憲法法庭有哪些和集會遊行相關的判決？" };
const LY = { label: "立法院議案", question: "立法院有哪些和集會遊行相關的議案？" };
const PRESS = { label: "警政署新聞稿", question: "警政署有哪些和集會遊行相關的新聞稿？" };
const EXPECTED = [KEYWORDLESS, JUDGMENT, LY];

test("chatEmptyRetrySuggestions offers 不限關鍵字 for keyword 大法官解釋 questions", () => {
  assert.deepEqual(
    chatEmptyRetrySuggestions("問題", { filters: { q: "集會遊行", kind: "constitutional_interpretation" }, records: [] }),
    EXPECTED,
  );
});

test("chatEmptyRetrySuggestions keeps 不限關鍵字 when jurisdiction is 全國", () => {
  assert.deepEqual(
    chatEmptyRetrySuggestions("問題", { filters: { q: "集會遊行", kind: "constitutional_interpretation", jurisdiction: "全國" }, records: [] }),
    EXPECTED,
  );
});

test("chatEmptyRetrySuggestions drops 不限關鍵字 when that question was just asked", () => {
  const data = { filters: { q: "集會遊行", kind: "constitutional_interpretation" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions(KEYWORDLESS.question, data), [JUDGMENT, LY, PRESS]);
  assert.deepEqual(
    chatEmptyRetrySuggestions("別的問題", { ...data, standalone_question: KEYWORDLESS.question }),
    [JUDGMENT, LY, PRESS],
  );
});

test("chatEmptyRetrySuggestions keeps the 憲法法庭判決 不限關鍵字 question for constitutional_judgment", () => {
  assert.deepEqual(
    chatEmptyRetrySuggestions("問題", { filters: { q: "集會遊行", kind: "constitutional_judgment" }, records: [] }),
    [{ label: "不限關鍵字", question: "憲法法庭最近有哪些判決？" }, LY, PRESS],
  );
});

test("chatEmptyRetrySuggestions keeps keyword-less 大法官解釋 suggestions unchanged", () => {
  const expected = ["警政署法規命令", "立法院議案", "警政署新聞稿"]
    .map(label => ({ label, question: CHAT_STARTER_QUESTIONS.find(i => i.label === label).question }));
  assert.deepEqual(
    chatEmptyRetrySuggestions("問題", { filters: { kind: "constitutional_interpretation" }, records: [] }),
    expected,
  );
});

test("chatEmptyRetrySuggestions stays empty for keyword 大法官解釋 with non-empty records", () => {
  assert.deepEqual(
    chatEmptyRetrySuggestions("問題", { filters: { q: "集會遊行", kind: "constitutional_interpretation" }, records: [{ id: 1, kind: "constitutional_interpretation" }] }),
    [],
  );
});
