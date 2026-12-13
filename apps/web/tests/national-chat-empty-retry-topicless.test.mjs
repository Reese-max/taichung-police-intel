import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, chatEmptyRetrySuggestions } from "../lib/national-chat.js";

const starter = label => CHAT_STARTER_QUESTIONS.find(i => i.label === label);
const FRAUD = { label: "打詐成效", question: starter("打詐成效").question };
const PRESS = { label: "警政署新聞稿", question: starter("警政署新聞稿").question };
const DATASET = { label: "開放資料集", question: starter("開放資料集").question };

test("chatEmptyRetrySuggestions suggests 不限日期 for a dated keyword-less city council query", () => {
  const data = {
    filters: { jurisdiction: "臺中市", from: "2026-11-01" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("臺中市議員最近質詢警察局哪些議題？", data), [
    { label: "不限日期", question: "臺中市議會議員質詢過警察局哪些議題？" },
  ]);
});

test("chatEmptyRetrySuggestions suggests 不限日期 for a dated council kind without a keyword", () => {
  const data = {
    filters: { jurisdiction: "桃園市", kind: "council_qa", to: "2026-06-30" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("桃園市議員上半年質詢", data), [
    { label: "不限日期", question: "桃園市議會議員質詢過警察局哪些議題？" },
  ]);
});

test("chatEmptyRetrySuggestions drops 不限日期 when that question was just asked", () => {
  const data = {
    filters: { jurisdiction: "臺中市", from: "2026-11-01" },
    records: [],
  };
  const asked = "臺中市議會議員質詢過警察局哪些議題？";
  assert.deepEqual(chatEmptyRetrySuggestions(asked, data), []);
  assert.deepEqual(chatEmptyRetrySuggestions("別的問題", { ...data, standalone_question: asked }), []);
});

test("chatEmptyRetrySuggestions stays empty for keyword-less queries without a dated council scope", () => {
  assert.deepEqual(chatEmptyRetrySuggestions("問題", {
    filters: { jurisdiction: "臺中市" },
    records: [],
  }), []);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", {
    filters: { jurisdiction: "臺中市", from: "  " },
    records: [],
  }), []);
  for (const jurisdiction of ["", "立法院", "全國"]) {
    assert.deepEqual(chatEmptyRetrySuggestions("問題", {
      filters: { jurisdiction, from: "2026-11-01" },
      records: [],
    }), []);
  }
  assert.deepEqual(chatEmptyRetrySuggestions("問題", {
    filters: { jurisdiction: "臺中市", kind: "tender", from: "2026-11-01" },
    records: [],
  }), []);
  assert.deepEqual(chatEmptyRetrySuggestions("問題", {
    filters: { jurisdiction: "臺中市", from: "2026-11-01" },
    records: [{ id: 1 }],
  }), []);
});

test("chatEmptyRetrySuggestions keeps national suggestions for a dated keyword-less national kind", () => {
  const data = {
    filters: { jurisdiction: "臺中市", kind: "stats_bulletin", from: "2026-11-01" },
    records: [],
  };
  const suggestions = chatEmptyRetrySuggestions("問題", data);
  assert.equal(suggestions[0]?.label, "打詐成效");
  assert.deepEqual(suggestions, [FRAUD, PRESS, DATASET]);
});

test("chatEmptyRetrySuggestions does not mutate the response data", () => {
  const data = {
    filters: { jurisdiction: "臺中市", from: "2026-11-01" },
    records: [],
  };
  const before = structuredClone(data);
  chatEmptyRetrySuggestions("臺中市議員最近質詢警察局哪些議題？", data);
  assert.deepEqual(data, before);
});
