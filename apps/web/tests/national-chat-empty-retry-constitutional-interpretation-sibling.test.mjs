import assert from "node:assert/strict";
import test from "node:test";
import { chatEmptyRetrySuggestions } from "../lib/national-chat.js";

const KEYWORDLESS = { label: "不限關鍵字", question: "大法官最近有哪些解釋？" };
const JUDGMENT = { label: "憲法法庭判決", question: "憲法法庭有哪些和集會遊行相關的判決？" };
const JUDGMENT_KEYWORDLESS = { label: "不限關鍵字", question: "憲法法庭最近有哪些判決？" };
const LY = { label: "立法院議案", question: "立法院有哪些和集會遊行相關的議案？" };
const PRESS = { label: "警政署新聞稿", question: "警政署有哪些和集會遊行相關的新聞稿？" };

test("chatEmptyRetrySuggestions suggests the same keyword in 憲法法庭判決 second", () => {
  assert.deepEqual(
    chatEmptyRetrySuggestions("問題", { filters: { q: "集會遊行", kind: "constitutional_interpretation" }, records: [] }),
    [KEYWORDLESS, JUDGMENT, LY],
  );
  assert.deepEqual(
    chatEmptyRetrySuggestions("問題", { filters: { q: "集會遊行", kind: "constitutional_interpretation", jurisdiction: "全國" }, records: [] }),
    [KEYWORDLESS, JUDGMENT, LY],
  );
});

test("chatEmptyRetrySuggestions keeps the 憲法法庭判決 sibling when 不限關鍵字 was just asked", () => {
  const data = { filters: { q: "集會遊行", kind: "constitutional_interpretation" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("大法官最近有哪些解釋？", data), [JUDGMENT, LY, PRESS]);
  assert.deepEqual(
    chatEmptyRetrySuggestions("別的問題", { ...data, standalone_question: "大法官最近有哪些解釋？" }),
    [JUDGMENT, LY, PRESS],
  );
});

test("chatEmptyRetrySuggestions drops the 憲法法庭判決 sibling when it was just asked", () => {
  assert.deepEqual(
    chatEmptyRetrySuggestions("憲法法庭有哪些和集會遊行相關的判決？", { filters: { q: "集會遊行", kind: "constitutional_interpretation" }, records: [] }),
    [KEYWORDLESS, LY, PRESS],
  );
});

test("chatEmptyRetrySuggestions does not add the sibling for constitutional_judgment", () => {
  assert.deepEqual(
    chatEmptyRetrySuggestions("問題", { filters: { q: "集會遊行", kind: "constitutional_judgment" }, records: [] }),
    [JUDGMENT_KEYWORDLESS, LY, PRESS],
  );
});

test("chatEmptyRetrySuggestions stays empty for keyword 大法官解釋 with non-empty records", () => {
  assert.deepEqual(
    chatEmptyRetrySuggestions("問題", { filters: { q: "集會遊行", kind: "constitutional_interpretation" }, records: [{ id: 1, kind: "constitutional_interpretation" }] }),
    [],
  );
});

test("chatEmptyRetrySuggestions never suggests 憲法法庭判決 without constitutional_interpretation", () => {
  for (const data of [
    { filters: { q: "集會遊行" }, records: [] },
    { filters: { q: "集會遊行", kind: "police_press_release" }, records: [] },
  ]) {
    const suggestions = chatEmptyRetrySuggestions("問題", data);
    assert.equal(suggestions.some(suggestion => suggestion.label === "憲法法庭判決"), false);
  }
});
