import assert from "node:assert/strict";
import test from "node:test";
import { validateAskResponse } from "../lib/national-search.js";
import { chatFollowUpSuggestions } from "../lib/national-chat.js";

const councilRecord = (id, proposer, jurisdiction = "臺中市") => ({ id, kind: "council_qa", jurisdiction, proposer });

test("validateAskResponse keeps a string proposer on records", () => {
  const data = validateAskResponse({
    parser: { kind: "rules" },
    filters: { q: "詐騙" },
    notice: "n",
    records: [{ id: 1, kind: "council_qa", jurisdiction: "臺中市", proposer: "王大明", title: "t", official_url: "https://example.org/1" }],
  });
  assert.equal(data.records[0].proposer, "王大明");
});

test("validateAskResponse defaults a missing proposer to null", () => {
  const data = validateAskResponse({
    parser: { kind: "rules" },
    filters: { q: "詐騙" },
    notice: "n",
    records: [{ id: 1, kind: "council_qa", jurisdiction: "臺中市", title: "t", official_url: "https://example.org/1" }],
  });
  assert.equal(data.records[0].proposer, null);
});

test("validateAskResponse rejects a non-string proposer", () => {
  assert.throws(() => validateAskResponse({
    parser: { kind: "rules" },
    filters: { q: "詐騙" },
    notice: "n",
    records: [{ id: 1, kind: "council_qa", jurisdiction: "臺中市", proposer: 5 }],
  }));
});

test("chatFollowUpSuggestions puts the most frequent councilor first", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [councilRecord(1, "王大明"), councilRecord(2, "李小華"), councilRecord(3, "王大明")],
  };
  const suggestions = chatFollowUpSuggestions("臺中市議會詐騙質詢", data);
  assert.equal(suggestions.length, 3);
  assert.deepEqual(suggestions[0], {
    label: "同一議員的其他質詢",
    question: "臺中市議會王大明議員問過警察局哪些問題？",
  });
  assert.equal(suggestions[1].label, "本局怎麼答");
});

test("chatFollowUpSuggestions breaks councilor ties by first-seen order", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [councilRecord(1, "李小華"), councilRecord(2, "王大明")],
  };
  const suggestions = chatFollowUpSuggestions("臺中市議會詐騙質詢", data);
  assert.ok(suggestions[0].question.includes("李小華議員"));
});

test("chatFollowUpSuggestions skips multi-name proposer values", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [councilRecord(1, "王大明、李小華"), councilRecord(2, "王大明等3人")],
  };
  assert.deepEqual(
    chatFollowUpSuggestions("臺中市議會詐騙質詢", data).map(item => item.label),
    ["本局怎麼答", "待追蹤事項", "可能被問什麼"],
  );
});

test("chatFollowUpSuggestions drops the councilor already asked about", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [councilRecord(1, "王大明"), councilRecord(2, "王大明")],
  };
  const suggestions = chatFollowUpSuggestions("臺中市議會王大明議員問過什麼？", data);
  assert.ok(!suggestions.some(item => item.label === "同一議員的其他質詢"));
});

test("chatFollowUpSuggestions ignores proposers outside the filtered jurisdiction", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [councilRecord(1, "王大明", "高雄市")],
  };
  const suggestions = chatFollowUpSuggestions("臺中市議會詐騙質詢", data);
  assert.ok(!suggestions.some(item => item.label === "同一議員的其他質詢"));
});

test("chatFollowUpSuggestions keeps the default three when records lack proposer", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [{ id: 1, kind: "council_qa", jurisdiction: "臺中市" }],
  };
  assert.deepEqual(
    chatFollowUpSuggestions("臺中市議會詐騙質詢", data).map(item => item.label),
    ["本局怎麼答", "待追蹤事項", "可能被問什麼"],
  );
});
