import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, chatEmptyRetrySuggestions } from "../lib/national-chat.js";

const KEYWORDLESS = { label: "不限關鍵字", question: "刑事局破案快訊有哪些？" };
const LY = { label: "立法院議案", question: "立法院有哪些和詐騙相關的議案？" };
const PRESS = { label: "警政署新聞稿", question: "警政署有哪些和詐騙相關的新聞稿？" };
const EXPECTED = [KEYWORDLESS, LY, PRESS];

test("chatEmptyRetrySuggestions offers 不限關鍵字 for keyword 刑事局破案快訊 questions", () => {
  assert.deepEqual(
    chatEmptyRetrySuggestions("問題", { filters: { q: "詐騙", kind: "cib_case_news" }, records: [] }),
    EXPECTED,
  );
});

test("chatEmptyRetrySuggestions keeps 不限關鍵字 when jurisdiction is 全國", () => {
  assert.deepEqual(
    chatEmptyRetrySuggestions("問題", { filters: { q: "詐騙", kind: "cib_case_news", jurisdiction: "全國" }, records: [] }),
    EXPECTED,
  );
});

test("chatEmptyRetrySuggestions drops 不限關鍵字 when that question was just asked", () => {
  const data = { filters: { q: "詐騙", kind: "cib_case_news" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions(KEYWORDLESS.question, data), [LY, PRESS]);
  assert.deepEqual(
    chatEmptyRetrySuggestions("別的問題", { ...data, standalone_question: KEYWORDLESS.question }),
    [LY, PRESS],
  );
});

test("chatEmptyRetrySuggestions keeps keyword-less 刑事局破案快訊 suggestions unchanged", () => {
  const expected = ["警政統計", "打詐成效", "警政署新聞稿"]
    .map(label => ({ label, question: CHAT_STARTER_QUESTIONS.find(i => i.label === label).question }));
  assert.deepEqual(
    chatEmptyRetrySuggestions("問題", { filters: { kind: "cib_case_news" }, records: [] }),
    expected,
  );
});

test("chatEmptyRetrySuggestions stays empty for keyword 刑事局破案快訊 with non-empty records", () => {
  assert.deepEqual(
    chatEmptyRetrySuggestions("問題", { filters: { q: "詐騙", kind: "cib_case_news" }, records: [{ id: 1, kind: "cib_case_news" }] }),
    [],
  );
});

test("chatEmptyRetrySuggestions keeps the 大法官解釋 不限關鍵字 question for constitutional_interpretation", () => {
  assert.deepEqual(
    chatEmptyRetrySuggestions("問題", { filters: { q: "集會遊行", kind: "constitutional_interpretation" }, records: [] }),
    [
      { label: "不限關鍵字", question: "大法官最近有哪些解釋？" },
      { label: "憲法法庭判決", question: "憲法法庭有哪些和集會遊行相關的判決？" },
      { label: "立法院議案", question: "立法院有哪些和集會遊行相關的議案？" },
    ],
  );
});
