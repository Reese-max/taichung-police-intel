import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatFollowUpSuggestions } from "../lib/national-chat.js";

const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("chatFollowUpSuggestions builds council case-A follow-ups from filters", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [{ id: 1, kind: "council_qa", jurisdiction: "臺中市" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("臺中市詐騙質詢", data), [
    { label: "本局怎麼答", question: "臺中市政府警察局怎麼答復議員有關詐騙的質詢？" },
    { label: "待追蹤事項", question: "臺中市議會質詢中，警察局答應研議或會後提供的詐騙相關事項有哪些？" },
    { label: "可能被問什麼", question: "臺中市議會議員最常問警察局哪些和詐騙有關的主題？" },
  ]);
});

test("chatFollowUpSuggestions infers jurisdiction from records without a keyword", () => {
  const data = {
    filters: { q: "" },
    records: [
      { id: 1, kind: "council_written_interpellation", jurisdiction: "新北市" },
      { id: 2, kind: "council_written_interpellation", jurisdiction: "臺北市" },
      { id: 3, kind: "council_qa", jurisdiction: "臺北市" },
    ],
  };
  assert.deepEqual(chatFollowUpSuggestions("議員問過什麼", data), [
    { label: "本局怎麼答", question: "臺北市政府警察局最近怎麼答復議員質詢？" },
    { label: "待追蹤事項", question: "臺北市議會質詢中，警察局答應研議或會後提供的事項有哪些？" },
    { label: "可能被問什麼", question: "臺北市議會議員最常問警察局哪些主題？" },
  ]);
});

test("chatFollowUpSuggestions builds case-B follow-ups for non-council records", () => {
  const data = {
    filters: { q: "監視器" },
    records: [{ id: 1, kind: "tender", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("監視器採購有哪些", data), [
    { label: "議會質詢", question: "各縣市議會議員最近有哪些監視器相關的警察局質詢？" },
    { label: "立法院議案", question: "立法院最近有哪些和監視器相關的議案？" },
    { label: "警政署新聞稿", question: "警政署最近有哪些和監視器相關的新聞稿？" },
  ]);
});

test("chatFollowUpSuggestions drops the question that was just asked", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [{ id: 1, kind: "council_qa", jurisdiction: "臺中市" }],
  };
  const asked = "臺中市政府警察局怎麼答復議員有關詐騙的質詢？";
  const rest = [
    { label: "待追蹤事項", question: "臺中市議會質詢中，警察局答應研議或會後提供的詐騙相關事項有哪些？" },
    { label: "可能被問什麼", question: "臺中市議會議員最常問警察局哪些和詐騙有關的主題？" },
  ];
  assert.deepEqual(chatFollowUpSuggestions(asked, data), rest);
  assert.deepEqual(chatFollowUpSuggestions("別的問題", { ...data, standalone_question: asked }), rest);
});

test("chatFollowUpSuggestions returns empty for missing or unusable data", () => {
  assert.deepEqual(chatFollowUpSuggestions("問題", null), []);
  assert.deepEqual(chatFollowUpSuggestions("問題", { filters: { q: "詐騙" }, records: [] }), []);
  assert.deepEqual(chatFollowUpSuggestions("問題", {
    filters: { q: "一二三四五六七八九十一二三四五六七八九十一" },
    records: [{ id: 1, kind: "tender", jurisdiction: "全國" }],
  }), [
    { label: "警政署法規命令", question: "警政署最近發布了哪些法規命令？" },
    { label: "立法院議案", question: "立法院最近有哪些和警察職權相關的議案？" },
    { label: "警政署新聞稿", question: "警政署最近發布了哪些新聞稿？" },
  ]);
  assert.deepEqual(chatFollowUpSuggestions("問題", {
    filters: {},
    records: [{ id: 1, kind: "unknown", jurisdiction: "全國" }],
  }), []);
});

test("chatFollowUpSuggestions does not mutate the response data", () => {
  const data = {
    filters: { q: "詐騙", jurisdiction: "臺中市" },
    records: [{ id: 1, kind: "council_qa", jurisdiction: "臺中市" }],
  };
  const before = structuredClone(data);
  chatFollowUpSuggestions("問題", data);
  assert.deepEqual(data, before);
});

test("ask page renders follow-up suggestion buttons", () => {
  assert.ok(askPage.includes("chatFollowUpSuggestions("));
  assert.ok(askPage.includes('aria-label="追問建議"'));
  assert.ok(!askPage.includes("dangerouslySetInnerHTML"));
});
