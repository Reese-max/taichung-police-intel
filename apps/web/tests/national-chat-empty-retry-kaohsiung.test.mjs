import assert from "node:assert/strict";
import test from "node:test";
import { chatEmptyRetrySuggestions } from "../lib/national-chat.js";

const KHH = { label: "最近一次質詢", question: "高雄市議會最近一次質詢是哪一天？有哪些議員列名？" };
const ALL = { label: "改查各縣市", question: "各縣市議會議員有哪些詐騙相關的警察局質詢？" };
const LY = { label: "立法院議案", question: "立法院有哪些和詐騙相關的議案？" };
const PRESS = { label: "警政署新聞稿", question: "警政署有哪些和詐騙相關的新聞稿？" };

test("chatEmptyRetrySuggestions suggests the latest Kaohsiung session first for a Kaohsiung keyword question", () => {
  const data = { filters: { q: "詐騙", jurisdiction: "高雄市" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("問題", data), [KHH, ALL, LY]);
});

test("chatEmptyRetrySuggestions drops 不限日期 for Kaohsiung even when dates are set", () => {
  const data = { filters: { q: "詐騙", jurisdiction: "高雄市", from: "2025-01-01" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("問題", data), [KHH, ALL, LY]);
});

test("chatEmptyRetrySuggestions suggests the latest Kaohsiung session for council kinds", () => {
  for (const kind of ["council_qa", "council_transcript"]) {
    const data = { filters: { q: "詐騙", jurisdiction: "高雄市", kind }, records: [] };
    assert.deepEqual(chatEmptyRetrySuggestions("問題", data), [KHH, ALL, LY]);
  }
});

test("chatEmptyRetrySuggestions leaves Kaohsiung with a non-council kind unchanged", () => {
  const data = { filters: { q: "詐騙", jurisdiction: "高雄市", kind: "police_press_release" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("問題", data), [ALL, LY]);
});

test("chatEmptyRetrySuggestions leaves other jurisdictions unchanged", () => {
  const data = { filters: { q: "詐騙", jurisdiction: "臺中市" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions("問題", data), [ALL, LY, PRESS]);
});

test("chatEmptyRetrySuggestions drops the Kaohsiung suggestion when that question was just asked", () => {
  const data = { filters: { q: "詐騙", jurisdiction: "高雄市" }, records: [] };
  assert.deepEqual(chatEmptyRetrySuggestions(KHH.question, data), [ALL, LY, PRESS]);
  assert.deepEqual(chatEmptyRetrySuggestions("別的問題", { ...data, standalone_question: KHH.question }), [ALL, LY, PRESS]);
});

test("chatEmptyRetrySuggestions returns empty when records exist", () => {
  const data = { filters: { q: "詐騙", jurisdiction: "高雄市" }, records: [{ id: 1 }] };
  assert.deepEqual(chatEmptyRetrySuggestions("問題", data), []);
});

test("chatEmptyRetrySuggestions does not mutate data for the Kaohsiung suggestion", () => {
  const data = { filters: { q: "詐騙", jurisdiction: "高雄市" }, records: [] };
  const before = structuredClone(data);
  chatEmptyRetrySuggestions("問題", data);
  assert.deepEqual(data, before);
});
