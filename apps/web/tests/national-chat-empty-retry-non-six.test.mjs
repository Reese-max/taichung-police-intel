import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, chatEmptyRetrySuggestions } from "../lib/national-chat.js";

const PRESS = { label: "警政署新聞稿", question: CHAT_STARTER_QUESTIONS.find(item => item.label === "警政署新聞稿").question };
const SIX_CITY_RETRY = { label: "改查六都議會", question: "六都議會議員最近有哪些警察局質詢？" };
const SIX_CITY_KEYWORD_RETRY = { label: "改查六都議會", question: "六都議會議員有哪些詐騙相關的警察局質詢？" };
const LY_BILL = { label: "立法院議案", question: "立法院有哪些和詐騙相關的議案？" };
const PRESS_KEYWORD = { label: "警政署新聞稿", question: "警政署有哪些和詐騙相關的新聞稿？" };

test("chatEmptyRetrySuggestions suggests six-city councils for a non-six county without keyword", () => {
  const data = { filters: { jurisdiction: "苗栗縣" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("苗栗縣議會質詢", data), [SIX_CITY_RETRY, PRESS]);
});

test("chatEmptyRetrySuggestions suggests six-city councils for a dated non-six county", () => {
  const data = { filters: { jurisdiction: "基隆市", from: "2026-01-01" }, records: [] };
  const suggestions = chatEmptyRetrySuggestions("基隆市議會質詢", data);
  assert.deepEqual(suggestions, [SIX_CITY_RETRY, PRESS]);
  assert.ok(!suggestions.some(item => item.label === "不限日期"));
});

test("chatEmptyRetrySuggestions suggests six-city councils for a non-six county council kind", () => {
  const data = { filters: { jurisdiction: "屏東縣", kind: "council_qa" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("屏東縣議會質詢", data), [SIX_CITY_RETRY, PRESS]);
});

test("chatEmptyRetrySuggestions normalises 台 to 臺 for a non-six county", () => {
  const data = { filters: { jurisdiction: "台東縣" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("台東縣議會質詢", data), [SIX_CITY_RETRY, PRESS]);
});

test("chatEmptyRetrySuggestions suggests six-city councils for a non-six county with keyword", () => {
  const data = { filters: { q: "詐騙", jurisdiction: "彰化縣" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("彰化縣詐騙質詢", data), [SIX_CITY_KEYWORD_RETRY, LY_BILL, PRESS_KEYWORD]);
});

test("chatEmptyRetrySuggestions drops 不限日期 and 改查各縣市 for a dated non-six county with keyword", () => {
  const data = { filters: { q: "詐騙", jurisdiction: "花蓮縣", from: "2025-01-01" }, records: [] };
  const suggestions = chatEmptyRetrySuggestions("花蓮縣詐騙質詢", data);
  assert.deepEqual(suggestions, [SIX_CITY_KEYWORD_RETRY, LY_BILL, PRESS_KEYWORD]);
  assert.ok(!suggestions.some(item => item.label === "不限日期" || item.label === "改查各縣市"));
});

test("chatEmptyRetrySuggestions dedupes the six-city question that was just asked", () => {
  const data = { filters: { jurisdiction: "苗栗縣" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("六都議會議員最近有哪些警察局質詢？", data), [PRESS]);
});

test("chatEmptyRetrySuggestions leaves non-council kinds and six cities unchanged", () => {
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { jurisdiction: "宜蘭縣", kind: "tender" }, records: [] }), []);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { jurisdiction: "苗栗縣" }, records: [{ id: 1 }] }), []);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { jurisdiction: "臺中市" }, records: [] }), []);
  const six = chatEmptyRetrySuggestions("臺中市詐騙質詢", { filters: { q: "詐騙", jurisdiction: "臺中市" }, records: [] });
  assert.equal(six[0].label, "改查各縣市");
});

test("chatEmptyRetrySuggestions does not mutate the response data for non-six counties", () => {
  const data = { filters: { q: "詐騙", jurisdiction: "彰化縣" }, records: [] };
  const before = structuredClone(data);
  chatEmptyRetrySuggestions("問題", data);
  assert.deepEqual(data, before);
});
