import assert from "node:assert/strict";
import test from "node:test";
import { chatEmptyRetrySuggestions } from "../lib/national-chat.js";

test("chatEmptyRetrySuggestions suggests 不限資料類型 for a six-city council kind", () => {
  const data = {
    filters: { jurisdiction: "臺中市", kind: "council_written_interpellation" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("臺中市議會書面質詢", data), [
    { label: "不限資料類型", question: "臺中市議會議員質詢過警察局哪些議題？" },
  ]);
});

test("chatEmptyRetrySuggestions normalizes 台 to 臺 in the suggestion", () => {
  const data = {
    filters: { jurisdiction: "台北市", kind: "council_qa" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("台北市議會質詢", data), [
    { label: "不限資料類型", question: "臺北市議會議員質詢過警察局哪些議題？" },
  ]);
});

test("chatEmptyRetrySuggestions drops 不限資料類型 when that question was just asked", () => {
  const data = {
    filters: { jurisdiction: "臺中市", kind: "council_written_interpellation" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("臺中市議會議員質詢過警察局哪些議題？", data), []);
  const standalone = {
    filters: { jurisdiction: "臺中市", kind: "council_written_interpellation" },
    records: [],
    standalone_question: "臺中市議會議員質詢過警察局哪些議題？",
  };
  assert.deepEqual(chatEmptyRetrySuggestions("臺中市議會書面質詢", standalone), []);
});

test("chatEmptyRetrySuggestions returns empty when the council-kind conditions do not hold", () => {
  const cases = [
    { filters: { jurisdiction: "臺中市" }, records: [] },
    { filters: { jurisdiction: "臺中市", kind: "tender" }, records: [] },
    { filters: { jurisdiction: "全國", kind: "council_qa" }, records: [] },
    { filters: { jurisdiction: "立法院", kind: "council_qa" }, records: [] },
    { filters: { kind: "council_qa" }, records: [] },
    { filters: { jurisdiction: "臺中市", kind: "council_written_interpellation" }, records: [{ id: 1 }] },
  ];
  for (const data of cases) {
    assert.deepEqual(chatEmptyRetrySuggestions("問題", data), []);
  }
});

test("chatEmptyRetrySuggestions keeps 不限日期 first for a dated council kind", () => {
  const data = {
    filters: { jurisdiction: "臺中市", kind: "council_qa", from: "2026-11-01" },
    records: [],
  };
  assert.deepEqual(chatEmptyRetrySuggestions("臺中市議會質詢", data), [
    { label: "不限日期", question: "臺中市議會議員質詢過警察局哪些議題？" },
  ]);
});

test("chatEmptyRetrySuggestions keeps 改查六都議會 for a non-six council kind", () => {
  const data = {
    filters: { jurisdiction: "苗栗縣", kind: "council_qa" },
    records: [],
  };
  const suggestions = chatEmptyRetrySuggestions("苗栗縣議會質詢", data);
  assert.equal(suggestions[0].label, "改查六都議會");
  assert.ok(!suggestions.some(item => item.label === "不限資料類型"));
});

test("chatEmptyRetrySuggestions does not mutate data for a council kind", () => {
  const data = {
    filters: { jurisdiction: "臺中市", kind: "council_written_interpellation" },
    records: [],
  };
  const before = structuredClone(data);
  chatEmptyRetrySuggestions("臺中市議會書面質詢", data);
  assert.deepEqual(data, before);
});
