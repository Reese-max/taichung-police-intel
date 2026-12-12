import assert from "node:assert/strict";
import test from "node:test";
import { chatEmptyRetrySuggestions } from "../lib/national-chat.js";

test("chatEmptyRetrySuggestions skips 立法院議案 when kind is ly_bill", () => {
  const data = {
    filters: { q: "詐騙", kind: "ly_bill" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("詐騙相關紀錄有哪些？", data), [
    { label: "警政署新聞稿", question: "警政署有哪些和詐騙相關的新聞稿？" },
  ]);
});

test("chatEmptyRetrySuggestions skips 立法院議案 when kind is ly_interp", () => {
  const data = {
    filters: { q: "詐騙", kind: "ly_interp" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("詐騙相關紀錄有哪些？", data), [
    { label: "警政署新聞稿", question: "警政署有哪些和詐騙相關的新聞稿？" },
  ]);
});

test("chatEmptyRetrySuggestions skips 警政署新聞稿 when kind is police_press_release", () => {
  const data = {
    filters: { q: "詐騙", kind: "police_press_release" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("詐騙相關紀錄有哪些？", data), [
    { label: "立法院議案", question: "立法院有哪些和詐騙相關的議案？" },
  ]);
});

test("chatEmptyRetrySuggestions keeps 改查各縣市 and 立法院議案 when kind is police_press_release", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市", kind: "police_press_release" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("詐騙相關紀錄有哪些？", data), [
    { label: "改查各縣市", question: "各縣市議會議員有哪些詐騙相關的警察局質詢？" },
    { label: "立法院議案", question: "立法院有哪些和詐騙相關的議案？" },
  ]);
});

test("chatEmptyRetrySuggestions treats other or missing kind values as today", () => {
  const expected = [
    { label: "立法院議案", question: "立法院有哪些和詐騙相關的議案？" },
    { label: "警政署新聞稿", question: "警政署有哪些和詐騙相關的新聞稿？" },
  ];
  for (const kind of ["tender", "", 5]) {
    const data = {
      filters: { q: "詐騙", kind },
      records: [],
    };
    assert.deepEqual(chatEmptyRetrySuggestions("問題", data), expected);
  }
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { q: "詐騙" }, records: [] }), expected);
});

test("chatEmptyRetrySuggestions does not mutate data when kind is set", () => {
  const data = {
    filters: { q: "詐騙", kind: "ly_bill" },
    records: [],
  };
  const before = structuredClone(data);
  chatEmptyRetrySuggestions("問題", data);
  assert.deepEqual(data, before);
});
