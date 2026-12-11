import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatPendingAnnouncement, chatPendingStatus } from "../lib/national-chat.js";

test("chatPendingAnnouncement shows the querying step under 8 seconds", () => {
  for (const value of [0, 3999, 7999]) {
    assert.equal(chatPendingAnnouncement(value), "正在查詢官方紀錄並整理回答");
  }
});

test("chatPendingAnnouncement shows the slow-response step from 8 seconds", () => {
  assert.equal(chatPendingAnnouncement(8000), "回應較慢，仍在等待");
  assert.equal(chatPendingAnnouncement(20000), "回應較慢，仍在等待");
});

test("chatPendingAnnouncement normalizes invalid input to the querying step", () => {
  for (const value of [-5, NaN, undefined, "x", Infinity]) {
    assert.equal(chatPendingAnnouncement(value), "正在查詢官方紀錄並整理回答");
  }
});

test("chatPendingAnnouncement text does not change from second to second", () => {
  assert.equal(chatPendingAnnouncement(1000), chatPendingAnnouncement(2000));
  for (const value of [0, 3999, 7999, 8000, 20000, -5, NaN, undefined, "x", Infinity]) {
    assert.ok(!chatPendingAnnouncement(value).includes("秒"), `announcement for ${value} contains 秒`);
  }
});

test("chatPendingAnnouncement is the step text of chatPendingStatus", () => {
  for (const value of [0, 5000, 8000, 25000]) {
    assert.ok(chatPendingStatus(value).startsWith(chatPendingAnnouncement(value) + "…"));
  }
});

test("ask page announces the step text in a visually hidden live region", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  const lines = page.split("\n");
  const statusLines = lines.filter(line => line.includes("chatPendingStatus(now - turn.id)"));
  assert.equal(statusLines.length, 1);
  assert.ok(statusLines[0].includes('aria-hidden="true"'));
  assert.ok(!statusLines[0].includes('role="status"'));
  const announcementLines = lines.filter(line => line.includes("chatPendingAnnouncement(now - turn.id)"));
  assert.equal(announcementLines.length, 1);
  assert.ok(announcementLines[0].includes('role="status"'));
  assert.ok(announcementLines[0].includes("national-visually-hidden"));
  assert.ok(!page.includes('<p role="status">{chatPendingStatus'));
});
