import assert from "node:assert/strict";
import test from "node:test";
import { chatEmptyRetrySuggestions } from "../lib/national-chat.js";

test("chatEmptyRetrySuggestions suggests 不限日期 for a dated city council query", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市", from: "2025-01-01", to: "2025-06-30" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("臺中市今年上半年詐騙質詢", data), [
    { label: "不限日期", question: "臺中市議會議員有哪些詐騙相關的警察局質詢？" },
    { label: "改查各縣市", question: "各縣市議會議員有哪些詐騙相關的警察局質詢？" },
    { label: "立法院議案", question: "立法院有哪些和詐騙相關的議案？" },
  ]);
});

test("chatEmptyRetrySuggestions suggests 不限日期 across cities without a jurisdiction", () => {
  const data = {
    filters: { q: "詐騙", from: "2025-01-01" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("今年上半年詐騙質詢", data), [
    { label: "不限日期", question: "各縣市議會議員有哪些詐騙相關的警察局質詢？" },
    { label: "立法院議案", question: "立法院有哪些和詐騙相關的議案？" },
    { label: "警政署新聞稿", question: "警政署有哪些和詐騙相關的新聞稿？" },
  ]);
});

test("chatEmptyRetrySuggestions skips 不限日期 for non-council kinds", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "立法院", kind: "ly_bill", to: "2025-06-30" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("立法院上半年詐騙議案", data), [
    { label: "警政署新聞稿", question: "警政署有哪些和詐騙相關的新聞稿？" },
  ]);
});

test("chatEmptyRetrySuggestions skips 不限日期 for 全國 with a non-council kind", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "全國", kind: "police_press_release", from: "2025-01-01" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("全國詐騙新聞稿", data), [
    { label: "立法院議案", question: "立法院有哪些和詐騙相關的議案？" },
  ]);
});

test("chatEmptyRetrySuggestions puts 不限日期 first for a dated council kind", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市", kind: "council_qa", from: "2025-01-01" },
    records: [],
  };
  const suggestions = chatEmptyRetrySuggestions("臺中市詐騙質詢", data);
  assert.deepEqual(suggestions[0], {
    label: "不限日期",
    question: "臺中市議會議員有哪些詐騙相關的警察局質詢？",
  });
});

test("chatEmptyRetrySuggestions drops 不限日期 when that question was just asked", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市", from: "2025-01-01", to: "2025-06-30" },
    records: [],
  };
  const suggestions = chatEmptyRetrySuggestions("臺中市議會議員有哪些詐騙相關的警察局質詢？", data);
  assert.deepEqual(suggestions, [
    { label: "改查各縣市", question: "各縣市議會議員有哪些詐騙相關的警察局質詢？" },
    { label: "立法院議案", question: "立法院有哪些和詐騙相關的議案？" },
    { label: "警政署新聞稿", question: "警政署有哪些和詐騙相關的新聞稿？" },
  ]);
  assert.ok(!suggestions.some(item => item.label === "不限日期"));
});

test("chatEmptyRetrySuggestions ignores whitespace-only dates", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市", from: "  ", to: "" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("臺中市詐騙質詢", data), [
    { label: "改查各縣市", question: "各縣市議會議員有哪些詐騙相關的警察局質詢？" },
    { label: "立法院議案", question: "立法院有哪些和詐騙相關的議案？" },
    { label: "警政署新聞稿", question: "警政署有哪些和詐騙相關的新聞稿？" },
  ]);
});

test("chatEmptyRetrySuggestions returns empty when records exist despite dates", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市", from: "2025-01-01", to: "2025-06-30" },
    records: [{ id: 1 }],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("臺中市今年上半年詐騙質詢", data), []);
});
