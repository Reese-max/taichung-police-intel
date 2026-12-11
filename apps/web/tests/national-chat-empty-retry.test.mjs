import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatEmptyRetrySuggestions } from "../lib/national-chat.js";

const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("chatEmptyRetrySuggestions builds retry buttons from filters", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("臺中市詐騙質詢", data), [
    { label: "改查各縣市", question: "各縣市議會議員有哪些詐騙相關的警察局質詢？" },
    { label: "立法院議案", question: "立法院有哪些和詐騙相關的議案？" },
    { label: "警政署新聞稿", question: "警政署有哪些和詐騙相關的新聞稿？" },
  ]);
});

test("chatEmptyRetrySuggestions skips the council suggestion without a city filter", () => {
  const data = {
    filters: { q: "監視器" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("監視器採購有哪些", data), [
    { label: "立法院議案", question: "立法院有哪些和監視器相關的議案？" },
    { label: "警政署新聞稿", question: "警政署有哪些和監視器相關的新聞稿？" },
  ]);
});

test("chatEmptyRetrySuggestions skips the council suggestion for 立法院", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "立法院" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("立法院詐騙議案", data), [
    { label: "立法院議案", question: "立法院有哪些和詐騙相關的議案？" },
    { label: "警政署新聞稿", question: "警政署有哪些和詐騙相關的新聞稿？" },
  ]);
});

test("chatEmptyRetrySuggestions drops the question that was just asked", () => {
  const data = {
    filters: { q: "詐騙" },
    records: [],
  };
  const asked = "立法院有哪些和詐騙相關的議案？";
  const rest = [
    { label: "警政署新聞稿", question: "警政署有哪些和詐騙相關的新聞稿？" },
  ];
  assert.deepEqual(chatEmptyRetrySuggestions(asked, data), rest);
  assert.deepEqual(chatEmptyRetrySuggestions("別的問題", { ...data, standalone_question: asked }), rest);
});

test("chatEmptyRetrySuggestions returns empty for missing or unusable data", () => {
  assert.deepEqual(chatEmptyRetrySuggestions("問題", null), []);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { q: "詐騙" }, records: [{ id: 1 }] }), []);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: {}, records: [] }), []);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", {
    filters: { q: "一二三四五六七八九十一二三四五六七八九十一" },
    records: [],
  }), []);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { q: "詐騙" }, records: "none" }), []);
});

test("chatEmptyRetrySuggestions does not mutate the response data", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [],
  };
  const before = structuredClone(data);
  chatEmptyRetrySuggestions("問題", data);
  assert.deepEqual(data, before);
});

test("ask page renders empty-result retry suggestion buttons", () => {
  assert.ok(askPage.includes("chatEmptyRetrySuggestions("));
  assert.ok(askPage.includes('aria-label="改問建議"'));
  assert.ok(askPage.includes("可以改問："));
  assert.ok(!askPage.includes("dangerouslySetInnerHTML"));
});
