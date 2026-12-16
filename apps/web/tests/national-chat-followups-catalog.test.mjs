import assert from "node:assert/strict";
import test from "node:test";
import { chatFollowUpSuggestions } from "../lib/national-chat.js";

const t = (id, proposer) => ({ id, kind: "council_transcript", jurisdiction: "高雄市", proposer });

test("chatFollowUpSuggestions offers catalog-answerable follow-ups for catalog-only councils", () => {
  const data = {
    filters: { jurisdiction: "高雄市" },
    records: [t(1, "王大明、李小華")],
  };
  assert.deepEqual(chatFollowUpSuggestions("高雄市議會有哪些警政相關質詢？", data), [
    { label: "最近一次質詢", question: "高雄市議會最近一次質詢是哪一天？有哪些議員列名？" },
    { label: "每次都列名的議員", question: "高雄市議會哪幾位議員每次質詢都列名？" },
  ]);
});

test("chatFollowUpSuggestions prepends the named councilor's listed dates", () => {
  const data = {
    filters: { jurisdiction: "高雄市" },
    records: [t(1, "王大明、李小華")],
  };
  assert.deepEqual(chatFollowUpSuggestions("高雄市議會王大明議員質詢過什麼？", data), [
    { label: "這位議員列名的質詢日", question: "高雄市議會王大明議員列名過哪些質詢日期？" },
    { label: "最近一次質詢", question: "高雄市議會最近一次質詢是哪一天？有哪些議員列名？" },
    { label: "每次都列名的議員", question: "高雄市議會哪幾位議員每次質詢都列名？" },
  ]);
});

test("chatFollowUpSuggestions omits the latest-meeting suggestion when the question already asks it", () => {
  const data = {
    filters: { jurisdiction: "高雄市" },
    records: [t(1, "王大明、李小華")],
  };
  const suggestions = chatFollowUpSuggestions("高雄市議會最近一次警消衛環質詢是哪一天？", data);
  assert.deepEqual(suggestions.map(item => item.label), ["每次都列名的議員"]);
});

test("chatFollowUpSuggestions omits the every-meeting suggestion when the question already asks it", () => {
  const data = {
    filters: { jurisdiction: "高雄市" },
    records: [t(1, "王大明、李小華")],
  };
  const suggestions = chatFollowUpSuggestions("高雄市議會有哪些議員每次都發言？", data);
  assert.deepEqual(suggestions.map(item => item.label), ["最近一次質詢"]);
});

test("chatFollowUpSuggestions never offers unanswerable follow-ups for catalog-only councils", () => {
  const data = {
    filters: { jurisdiction: "高雄市" },
    records: [t(1, "王大明、李小華")],
  };
  const questions = [
    "高雄市議會有哪些警政相關質詢？",
    "高雄市議會王大明議員質詢過什麼？",
    "高雄市議會最近一次警消衛環質詢是哪一天？",
    "高雄市議會有哪些議員每次都發言？",
  ];
  for (const question of questions) {
    for (const suggestion of chatFollowUpSuggestions(question, data)) {
      assert.ok(!suggestion.question.includes("怎麼答"));
      assert.ok(!suggestion.question.includes("追蹤"));
    }
  }
});

test("chatFollowUpSuggestions keeps current behavior for mixed council records", () => {
  const data = {
    filters: { jurisdiction: "高雄市" },
    records: [
      t(1, "王大明、李小華"),
      { id: 2, kind: "council_qa", jurisdiction: "高雄市", proposer: "王大明" },
    ],
  };
  const suggestions = chatFollowUpSuggestions("高雄市議會有哪些警政相關質詢？", data);
  const labels = suggestions.map(item => item.label);
  assert.ok(labels.includes("本局怎麼答"));
  for (const label of ["這位議員列名的質詢日", "最近一次質詢", "每次都列名的議員"]) {
    assert.ok(!labels.includes(label));
  }
});

test("chatFollowUpSuggestions does not mutate the response data for catalog-only councils", () => {
  const data = {
    filters: { jurisdiction: "高雄市" },
    records: [t(1, "王大明、李小華")],
  };
  const before = structuredClone(data);
  chatFollowUpSuggestions("高雄市議會有哪些警政相關質詢？", data);
  assert.deepEqual(data, before);
});
