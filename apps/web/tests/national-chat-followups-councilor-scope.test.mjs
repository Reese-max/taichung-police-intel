import assert from "node:assert/strict";
import test from "node:test";
import { chatFollowUpSuggestions } from "../lib/national-chat.js";

const record = (id, proposer) => ({ id, kind: "council_qa", jurisdiction: "臺中市", proposer });

test("chatFollowUpSuggestions scopes follow-ups to the councilor named in the question", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [record(1, "王大明"), record(2, "王大明")],
  };
  const suggestions = chatFollowUpSuggestions("臺中市議會王大明議員問過警察局哪些詐騙問題？", data);
  assert.deepEqual(suggestions, [
    { label: "本局怎麼答", question: "臺中市政府警察局怎麼答復王大明議員有關詐騙的質詢？" },
    { label: "待追蹤事項", question: "臺中市議會質詢中，警察局答應研議或會後提供的詐騙相關事項有哪些？" },
    { label: "這位議員可能問什麼", question: "臺中市議會王大明議員下次可能會問警察局什麼？" },
  ]);
});

test("chatFollowUpSuggestions scopes follow-ups without a keyword", () => {
  const data = {
    filters: { jurisdiction: "臺中市" },
    records: [record(1, "王大明"), record(2, "王大明")],
  };
  const suggestions = chatFollowUpSuggestions("臺中市議會王大明議員問過什麼？", data);
  assert.equal(suggestions.find(item => item.label === "本局怎麼答").question, "臺中市政府警察局怎麼答復王大明議員的質詢？");
  assert.equal(suggestions.find(item => item.label === "這位議員可能問什麼").question, "臺中市議會王大明議員下次可能會問警察局什麼？");
});

test("chatFollowUpSuggestions scopes follow-ups via standalone_question", () => {
  const data = {
    filters: { jurisdiction: "臺中市" },
    standalone_question: "臺中市議會王大明議員問過什麼？",
    records: [record(1, "王大明"), record(2, "王大明")],
  };
  const suggestions = chatFollowUpSuggestions("那他呢？", data);
  assert.ok(suggestions.some(item => item.label === "這位議員可能問什麼"));
  assert.ok(!suggestions.some(item => item.label === "同一議員的其他質詢"));
});

test("chatFollowUpSuggestions keeps city-wide follow-ups when no councilor is named", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [record(1, "王大明"), record(2, "王大明")],
  };
  const suggestions = chatFollowUpSuggestions("臺中市議會詐騙質詢", data);
  assert.deepEqual(suggestions.map(item => item.label), ["同一議員的其他質詢", "本局怎麼答", "待追蹤事項"]);
  assert.equal(suggestions[1].question, "臺中市政府警察局怎麼答復議員有關詐騙的質詢？");
});

test("chatFollowUpSuggestions still drops the forecast candidate on forecast intent", () => {
  const data = {
    filters: { jurisdiction: "臺中市" },
    records: [record(1, "王大明"), record(2, "王大明")],
  };
  const suggestions = chatFollowUpSuggestions("臺中市議會王大明議員下次可能會問什麼？", data);
  assert.deepEqual(suggestions.map(item => item.label), ["本局怎麼答", "待追蹤事項"]);
});
