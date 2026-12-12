import assert from "node:assert/strict";
import test from "node:test";
import { chatFollowUpSuggestions } from "../lib/national-chat.js";

const COUNCIL = { label: "議會質詢", question: "各縣市議會議員最近有哪些監視器相關的警察局質詢？" };
const LY = { label: "立法院議案", question: "立法院最近有哪些和監視器相關的議案？" };
const PRESS = { label: "警政署新聞稿", question: "警政署最近有哪些和監視器相關的新聞稿？" };
const PROCUREMENT = { label: "政府採購", question: "警察局最近有哪些和監視器相關的採購案？" };

test("chatFollowUpSuggestions drops 立法院議案 when all records are ly_bill", () => {
  const data = {
    filters: { q: "監視器" },
    records: [{ id: 1, kind: "ly_bill", jurisdiction: "立法院" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("監視器相關議案", data), [COUNCIL, PRESS, PROCUREMENT]);
});

test("chatFollowUpSuggestions drops 警政署新聞稿 when all records are police_press_release", () => {
  const data = {
    filters: { q: "監視器" },
    records: [{ id: 1, kind: "police_press_release", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("監視器新聞稿", data), [COUNCIL, LY, PROCUREMENT]);
});

test("chatFollowUpSuggestions keeps the original three for mixed record kinds", () => {
  const data = {
    filters: { q: "監視器" },
    records: [
      { id: 1, kind: "ly_bill", jurisdiction: "立法院" },
      { id: 2, kind: "tender", jurisdiction: "全國" },
    ],
  };
  assert.deepEqual(chatFollowUpSuggestions("監視器", data), [COUNCIL, LY, PRESS]);
});

test("chatFollowUpSuggestions keeps the original three for tender-only records", () => {
  const data = {
    filters: { q: "監視器" },
    records: [{ id: 1, kind: "tender", jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("監視器採購有哪些", data), [COUNCIL, LY, PRESS]);
});

test("chatFollowUpSuggestions keeps the original three when records have no kind", () => {
  const data = {
    filters: { q: "監視器" },
    records: [{ id: 1, jurisdiction: "全國" }],
  };
  assert.deepEqual(chatFollowUpSuggestions("監視器", data), [COUNCIL, LY, PRESS]);
});
