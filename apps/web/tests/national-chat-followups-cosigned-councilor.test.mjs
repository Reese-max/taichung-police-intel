import assert from "node:assert/strict";
import test from "node:test";
import { chatFollowUpSuggestions } from "../lib/national-chat.js";

const record = (id, proposer) => ({ id, kind: "council_qa", jurisdiction: "臺中市", proposer });

test("chatFollowUpSuggestions scopes follow-ups to a councilor in co-signed proposers", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [record(1, "王大明、李小華"), record(2, "李小華、陳美玲")],
  };
  assert.deepEqual(
    chatFollowUpSuggestions("臺中市議會李小華議員問過警察局哪些詐騙問題？", data),
    [
      { label: "本局怎麼答", question: "臺中市政府警察局怎麼答復李小華議員有關詐騙的質詢？" },
      { label: "待追蹤事項", question: "臺中市議會質詢中，警察局答應研議或會後提供的詐騙相關事項有哪些？" },
      { label: "這位議員可能問什麼", question: "臺中市議會李小華議員下次可能會問警察局什麼？" },
    ],
  );
});

test("chatFollowUpSuggestions scopes follow-ups to a councilor with 議員 suffix", () => {
  const data = {
    filters: { jurisdiction: "臺中市" },
    records: [record(1, "李小華議員"), record(2, "李小華議員")],
  };
  const suggestions = chatFollowUpSuggestions("臺中市議會李小華議員問過什麼？", data);
  assert.equal(
    suggestions.find(item => item.label === "本局怎麼答")?.question,
    "臺中市政府警察局怎麼答復李小華議員的質詢？",
  );
  assert.ok(suggestions.some(item =>
    item.label === "這位議員可能問什麼" && item.question === "臺中市議會李小華議員下次可能會問警察局什麼？"));
});

test("chatFollowUpSuggestions scopes follow-ups to a councilor with a count suffix", () => {
  const data = {
    filters: { jurisdiction: "臺中市" },
    records: [record(1, "李小華等3人"), record(2, "李小華等3人")],
  };
  const suggestions = chatFollowUpSuggestions("臺中市議會李小華議員問過什麼？", data);
  assert.ok(suggestions.some(item =>
    item.label === "這位議員可能問什麼" && item.question === "臺中市議會李小華議員下次可能會問警察局什麼？"));
});

test("chatFollowUpSuggestions keeps the unnamed fallback for co-signed proposers", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [record(1, "王大明、李小華"), record(2, "王大明、李小華")],
  };
  assert.deepEqual(
    chatFollowUpSuggestions("臺中市議會詐騙質詢", data).map(item => item.label),
    ["本局怎麼答", "待追蹤事項", "可能被問什麼"],
  );
});

test("chatFollowUpSuggestions does not scope to a councilor missing from records", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [record(1, "王大明、李小華")],
  };
  const suggestions = chatFollowUpSuggestions("臺中市議會林志明議員問過警察局哪些詐騙問題？", data);
  assert.ok(!suggestions.some(item => item.label === "這位議員可能問什麼"));
});
