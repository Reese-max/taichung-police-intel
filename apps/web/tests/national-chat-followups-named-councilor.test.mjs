import assert from "node:assert/strict";
import test from "node:test";
import { chatFollowUpSuggestions } from "../lib/national-chat.js";

const record = (id, proposer) => ({ id, kind: "council_qa", jurisdiction: "臺中市", proposer });

test("chatFollowUpSuggestions scopes to the named councilor over the most frequent", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [record(1, "李小華"), record(2, "李小華"), record(3, "李小華"), record(4, "王大明")],
  };
  const suggestions = chatFollowUpSuggestions("臺中市議會王大明議員問過警察局哪些詐騙問題？", data);
  assert.deepEqual(suggestions, [
    { label: "本局怎麼答", question: "臺中市政府警察局怎麼答復王大明議員有關詐騙的質詢？" },
    { label: "待追蹤事項", question: "臺中市議會質詢中，警察局答應研議或會後提供的詐騙相關事項有哪些？" },
    { label: "這位議員可能問什麼", question: "臺中市議會王大明議員下次可能會問警察局什麼？" },
  ]);
});

test("chatFollowUpSuggestions finds the named councilor via standalone_question", () => {
  const data = {
    filters: { jurisdiction: "臺中市" },
    standalone_question: "臺中市議會王大明議員問過什麼？",
    records: [record(1, "李小華"), record(2, "李小華"), record(3, "王大明")],
  };
  const suggestions = chatFollowUpSuggestions("那他呢？", data);
  assert.ok(!suggestions.some(item => item.label === "同一議員的其他質詢"));
  assert.equal(
    suggestions.find(item => item.label === "本局怎麼答").question,
    "臺中市政府警察局怎麼答復王大明議員的質詢？",
  );
});

test("chatFollowUpSuggestions picks the named councilor with the most records", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [record(1, "李小華"), record(2, "王大明"), record(3, "王大明")],
  };
  const suggestions = chatFollowUpSuggestions("臺中市議會李小華和王大明議員問過哪些詐騙問題？", data);
  assert.equal(
    suggestions.find(item => item.label === "本局怎麼答").question,
    "臺中市政府警察局怎麼答復王大明議員有關詐騙的質詢？",
  );
});

test("chatFollowUpSuggestions falls back to the most frequent when none is named", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [record(1, "李小華"), record(2, "李小華")],
  };
  const suggestions = chatFollowUpSuggestions("臺中市議會陳美玲議員問過哪些詐騙問題？", data);
  assert.deepEqual(suggestions[0], {
    label: "同一議員的其他質詢",
    question: "臺中市議會李小華議員問過警察局哪些問題？",
  });
});
