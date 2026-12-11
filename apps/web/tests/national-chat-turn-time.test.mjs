import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatTurnTimeLabel } from "../lib/national-chat.js";

test("chatTurnTimeLabel formats the turn's ask time as 提問於 M/D HH:mm", () => {
  const turn = { id: Date.UTC(2026, 11, 11, 6, 5), status: "done", question: "q" };
  assert.equal(chatTurnTimeLabel(turn), "提問於 12/11 14:05");
});

test("chatTurnTimeLabel shows the time for error turns too", () => {
  const turn = { id: Date.UTC(2026, 11, 11, 6, 5), status: "error", question: "q" };
  assert.equal(chatTurnTimeLabel(turn), "提問於 12/11 14:05");
});

test("chatTurnTimeLabel shows nothing while a turn is loading", () => {
  const turn = { id: Date.UTC(2026, 11, 11, 6, 5), status: "loading", question: "q" };
  assert.equal(chatTurnTimeLabel(turn), "");
});

test("chatTurnTimeLabel returns empty string for invalid input", () => {
  assert.equal(chatTurnTimeLabel(null), "");
  assert.equal(chatTurnTimeLabel(undefined), "");
  for (const id of ["1765433100000", 0, NaN, 8.64e15 + 1]) {
    assert.equal(chatTurnTimeLabel({ id, status: "done" }), "", `expected "" for id ${String(id)}`);
  }
});

test("ask page renders the ask time under each question bubble", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  assert.ok(page.includes("chatTurnTimeLabel(turn)"));
  assert.ok(page.includes("national-chat-question-time"));
  const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");
  assert.ok(css.includes(".national-chat-question-time"));
});
