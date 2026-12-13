import assert from "node:assert/strict";
import test from "node:test";
import { chatArrivalAnnouncement, chatNoAnswerMessage } from "../lib/national-chat.js";

test("chatArrivalAnnouncement announces the specific not-found reason and tips", () => {
  const data = {
    answer: null,
    records: [],
    filters: { q: "詐騙", jurisdiction: "臺中市", kind: "", from: "", to: "" },
  };
  const announcement = chatArrivalAnnouncement(data);
  assert.equal(announcement, chatNoAnswerMessage(data));
  assert.ok(announcement.includes("關鍵字「詐騙」"));
  assert.ok(announcement.includes("臺中市"));
  assert.notEqual(announcement, "查不到可直接回答的官方紀錄。");
});

test("chatArrivalAnnouncement announces matched records without a direct answer", () => {
  const data = {
    answer: { sentences: [] },
    records: [{ id: 1, title: "t" }],
    filters: { q: "詐騙", jurisdiction: "臺中市", kind: "", from: "", to: "" },
  };
  const announcement = chatArrivalAnnouncement(data);
  assert.equal(announcement, chatNoAnswerMessage(data));
  assert.ok(announcement.startsWith("找到 1 筆符合條件"));
});

test("chatArrivalAnnouncement keeps the generic text when no filters produce a reason", () => {
  const data = {
    answer: null,
    records: [],
    filters: { q: "", jurisdiction: "", kind: "", from: "", to: "" },
  };
  assert.equal(chatArrivalAnnouncement(data), "查不到可直接回答的官方紀錄。");
});

test("chatArrivalAnnouncement still announces the sentence count", () => {
  const data = {
    answer: { sentences: [{ text: "a" }] },
    records: [],
    filters: { q: "詐騙" },
  };
  assert.equal(chatArrivalAnnouncement(data), "回答已產生，共 1 句。");
});
