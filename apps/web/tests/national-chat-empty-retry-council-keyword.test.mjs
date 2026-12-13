import assert from "node:assert/strict";
import test from "node:test";
import { chatEmptyRetrySuggestions } from "../lib/national-chat.js";

const COUNCIL = { label: "改查議會質詢", question: "各縣市議會議員有哪些酒駕相關的警察局質詢？" };
const LY = { label: "立法院議案", question: "立法院有哪些和酒駕相關的議案？" };
const PRESS = { label: "警政署新聞稿", question: "警政署有哪些和酒駕相關的新聞稿？" };

test("chatEmptyRetrySuggestions offers 改查議會質詢 for national-only kinds with a keyword", () => {
  for (const kind of ["stats_bulletin", "fraud_statistic", "dataset"]) {
    assert.deepEqual(chatEmptyRetrySuggestions("問題", { filters: { q: "酒駕", kind }, records: [] }), [COUNCIL, LY, PRESS]);
  }
});

test("chatEmptyRetrySuggestions keeps 改查議會質詢 when a jurisdiction is also set", () => {
  const data = { filters: { q: "酒駕", jurisdiction: "臺中市", kind: "dataset" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("問題", data), [COUNCIL, LY, PRESS]);
});

test("chatEmptyRetrySuggestions drops 改查議會質詢 when that question was just asked", () => {
  const data = { filters: { q: "酒駕", kind: "stats_bulletin" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions(COUNCIL.question, data), [LY, PRESS]);
  assert.deepEqual(chatEmptyRetrySuggestions("別的問題", { ...data, standalone_question: COUNCIL.question }), [LY, PRESS]);
});

test("chatEmptyRetrySuggestions leaves police_press_release unchanged", () => {
  const data = { filters: { q: "詐騙", kind: "police_press_release" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("問題", data), [
    { label: "立法院議案", question: "立法院有哪些和詐騙相關的議案？" },
  ]);
});

test("chatEmptyRetrySuggestions returns empty when records exist for national-only kinds", () => {
  const data = { filters: { q: "酒駕", kind: "stats_bulletin" }, records: [{ id: 1, kind: "stats_bulletin" }] };
  assert.deepEqual(chatEmptyRetrySuggestions("問題", data), []);
});

test("chatEmptyRetrySuggestions does not mutate data for the council retry", () => {
  const data = { filters: { q: "酒駕", jurisdiction: "臺中市", kind: "dataset" }, records: [] };
  const before = structuredClone(data);
  chatEmptyRetrySuggestions("問題", data);
  assert.deepEqual(data, before);
});
