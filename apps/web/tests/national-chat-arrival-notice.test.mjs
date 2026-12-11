import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatArrivalAnnouncement } from "../lib/national-chat.js";

test("chatArrivalAnnouncement announces the number of sentences", () => {
  assert.equal(
    chatArrivalAnnouncement({ answer: { sentences: [{ text: "a" }, { text: "b" }] } }),
    "回答已產生，共 2 句。",
  );
});

test("chatArrivalAnnouncement falls back when there is no direct answer", () => {
  assert.equal(chatArrivalAnnouncement({ answer: { sentences: [] } }), "查不到可直接回答的官方紀錄。");
  assert.equal(chatArrivalAnnouncement({ answer: null }), "查不到可直接回答的官方紀錄。");
  assert.equal(chatArrivalAnnouncement(null), "查不到可直接回答的官方紀錄。");
  assert.equal(chatArrivalAnnouncement(undefined), "查不到可直接回答的官方紀錄。");
});

const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("ask page announces only a short arrival notice, not the whole thread", () => {
  assert.doesNotMatch(page, /className='national-chat-thread'[^>]*aria-live/);
  assert.doesNotMatch(page, /className="national-chat-thread"[^>]*aria-live/);
  assert.ok(page.includes("chatArrivalAnnouncement(data)"));
  assert.ok(page.includes("{arrivalNotice}"));
  assert.match(page, /role="status" aria-live="polite" className="national-visually-hidden">\{arrivalNotice\}/);
});
