import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { chatDrawerTabTarget } from "../lib/national-chat.js";

const page = readFileSync(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("chatDrawerTabTarget wraps Tab focus at the drawer edges", () => {
  assert.equal(chatDrawerTabTarget({ key: "Tab", shiftKey: false }, 2, 3), "first");
  assert.equal(chatDrawerTabTarget({ key: "Tab", shiftKey: true }, 0, 3), "last");
  assert.equal(chatDrawerTabTarget({ key: "Tab", shiftKey: false }, 0, 3), null);
  assert.equal(chatDrawerTabTarget({ key: "Tab", shiftKey: true }, 2, 3), null);
});

test("chatDrawerTabTarget returns first/last when focus is outside the drawer", () => {
  assert.equal(chatDrawerTabTarget({ key: "Tab", shiftKey: false }, -1, 3), "first");
  assert.equal(chatDrawerTabTarget({ key: "Tab", shiftKey: true }, -1, 3), "last");
});

test("chatDrawerTabTarget returns null for non-Tab keys and invalid input", () => {
  assert.equal(chatDrawerTabTarget({ key: "Enter" }, 0, 3), null);
  assert.equal(chatDrawerTabTarget(null, 0, 3), null);
  assert.equal(chatDrawerTabTarget({ key: "Tab" }, 0, 0), null);
});

test("ask page traps Tab focus inside the national-chat-history drawer", () => {
  assert.ok(page.includes("chatDrawerTabTarget("), "page imports/calls chatDrawerTabTarget");
  assert.ok(page.includes('getElementById("national-chat-history")'), "page reads the drawer element");
  assert.ok(page.includes("event.preventDefault()"), "page prevents default Tab navigation");
  assert.ok(page.includes('"Escape"'), "page still closes the drawer on Escape");
});
