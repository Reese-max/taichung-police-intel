import assert from "node:assert/strict";
import test from "node:test";
import { chatEmptyRetrySuggestions } from "../lib/national-chat.js";

const ORDER_LISTING = { label: "不限關鍵字", question: "警政署最近發布了哪些法規命令？" };
const DRAFT_LISTING = { label: "不限關鍵字", question: "警政署最近預告了哪些法規草案？" };

test("chatEmptyRetrySuggestions suggests the keyword-free law-order listing first for a keyword law-order question", () => {
  const data = { filters: { q: "酒駕", jurisdiction: "全國", kind: "police_law_order" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("警政署有哪些和酒駕相關的法規命令？", data), [
    ORDER_LISTING,
    { label: "立法院議案", question: "立法院有哪些和酒駕相關的議案？" },
    { label: "警政署新聞稿", question: "警政署有哪些和酒駕相關的新聞稿？" },
  ]);
});

test("chatEmptyRetrySuggestions suggests the keyword-free law-draft listing first for a keyword law-draft question", () => {
  const data = { filters: { q: "槍砲", kind: "police_law_draft" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("問題", data), [
    DRAFT_LISTING,
    { label: "立法院議案", question: "立法院有哪些和槍砲相關的議案？" },
    { label: "警政署新聞稿", question: "警政署有哪些和槍砲相關的新聞稿？" },
  ]);
});

test("chatEmptyRetrySuggestions does not repeat the listing question that was just asked", () => {
  const data = { filters: { q: "酒駕", kind: "police_law_order" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("警政署最近發布了哪些法規命令？", data), [
    { label: "立法院議案", question: "立法院有哪些和酒駕相關的議案？" },
    { label: "警政署新聞稿", question: "警政署有哪些和酒駕相關的新聞稿？" },
  ]);
});

test("chatEmptyRetrySuggestions adds no keyword-free listing for other kinds", () => {
  const cases = [
    { filters: { q: "詐騙", kind: "police_press_release" }, records: [] },
    { filters: { q: "酒駕" }, records: [] },
  ];
  for (const data of cases) {
    const suggestions = chatEmptyRetrySuggestions("問題", data);
    assert.ok(suggestions.every(item => item.label !== "不限關鍵字"));
  }
});

test("chatEmptyRetrySuggestions stays empty for law kinds when records exist", () => {
  const data = { filters: { q: "酒駕", kind: "police_law_order" }, records: [{ id: 1, kind: "police_law_order" }] };
  assert.deepEqual(chatEmptyRetrySuggestions("問題", data), []);
});
