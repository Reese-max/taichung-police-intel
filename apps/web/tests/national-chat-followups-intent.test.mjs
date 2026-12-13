import assert from "node:assert/strict";
import test from "node:test";
import { chatFollowUpSuggestions } from "../lib/national-chat.js";

const labels = list => list.map(item => item.label);

test("chatFollowUpSuggestions drops the same-intent candidate after a 怎麼答 question", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "桃園市" },
    records: [{ id: 1, kind: "council_qa", jurisdiction: "桃園市" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("桃園市政府警察局在市政總質詢怎麼答復詐騙問題？", data), [
    { label: "待追蹤事項", question: "桃園市議會質詢中，警察局答應研議或會後提供的詐騙相關事項有哪些？" },
    { label: "可能被問什麼", question: "桃園市議會議員最常問警察局哪些和詐騙有關的主題？" },
  ]);
});

test("chatFollowUpSuggestions drops the same-intent candidate after a 待追蹤事項 question", () => {
  const data = {
    filters: { q: "", jurisdiction: "臺北市" },
    records: [{ id: 1, kind: "council_written_interpellation", jurisdiction: "臺北市" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("臺北市議會書面質詢中，警察局答應研議或會後提供的事項有哪些？", data), [
    { label: "本局怎麼答", question: "臺北市政府警察局最近怎麼答復議員質詢？" },
    { label: "可能被問什麼", question: "臺北市議會議員最常問警察局哪些主題？" },
  ]);
});

test("chatFollowUpSuggestions drops the same-intent candidate after a 可能被問什麼 question", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [{ id: 1, kind: "council_qa", jurisdiction: "臺中市" }],
  };
  assert.deepEqual(labels(chatFollowUpSuggestions("臺中市議會下個會期可能被問什麼詐騙問題？", data)), ["本局怎麼答", "待追蹤事項"]);
});

test("chatFollowUpSuggestions reads intent from standalone_question", () => {
  const data = {
    standalone_question: "高雄市政府警察局怎麼答復詐騙質詢？",
    filters: { q: "詐騙", jurisdiction: "高雄市" },
    records: [{ id: 1, kind: "council_qa", jurisdiction: "高雄市" }],
  };
  assert.deepEqual(labels(chatFollowUpSuggestions("那高雄呢？", data)), ["待追蹤事項", "可能被問什麼"]);
});

test("chatFollowUpSuggestions keeps the councilor suggestion first", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "桃園市" },
    records: [{ id: 1, kind: "council_qa", jurisdiction: "桃園市", proposer: "王大明" }],
  };
  assert.deepEqual(labels(chatFollowUpSuggestions("桃園市政府警察局在市政總質詢怎麼答復詐騙問題？", data)), ["同一議員的其他質詢", "待追蹤事項", "可能被問什麼"]);
});

test("chatFollowUpSuggestions leaves the keyword branch unchanged", () => {
  const data = {
    filters: { q: "監視器" },
    records: [{ id: 1, kind: "tender", jurisdiction: "全國" }],
  };
  assert.deepEqual(labels(chatFollowUpSuggestions("監視器採購怎麼答復", data)), ["議會質詢", "立法院議案", "警政署新聞稿"]);
});

test("chatFollowUpSuggestions never leaks the intent key", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "桃園市" },
    records: [{ id: 1, kind: "council_qa", jurisdiction: "桃園市", proposer: "王大明" }],
  };
  for (const question of ["桃園市政府警察局在市政總質詢怎麼答復詐騙問題？", "別的問題"]) {
    for (const suggestion of chatFollowUpSuggestions(question, data)) {
      assert.deepEqual(Object.keys(suggestion).sort(), ["label", "question"]);
    }
  }
});
