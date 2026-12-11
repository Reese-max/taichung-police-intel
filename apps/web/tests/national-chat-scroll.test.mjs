import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatScrollTarget, chatScrollBehavior } from "../lib/national-chat-scroll.js";

test("chatScrollTarget scrolls to a newly appended loading turn", () => {
  const previous = [{ id: 1, question: "q1", status: "done" }];
  const next = [...previous, { id: 2, question: "q2", status: "loading" }];
  assert.equal(chatScrollTarget(previous, next), 2);
});

test("chatScrollTarget scrolls to the replacement loading turn on 重試 or 重新產生", () => {
  const previous = [
    { id: 1, question: "q1", status: "done" },
    { id: 2, question: "q2", status: "done" },
  ];
  const next = [
    { id: 1, question: "q1", status: "done" },
    { id: 3, question: "q2", status: "loading" },
  ];
  assert.equal(chatScrollTarget(previous, next), 3);
});

test("chatScrollTarget scrolls when the pending turn's answer arrives or errors", () => {
  const previous = [{ id: 5, question: "q5", status: "loading" }];
  assert.equal(chatScrollTarget(previous, [{ id: 5, question: "q5", status: "done" }]), 5);
  assert.equal(chatScrollTarget(previous, [{ id: 5, question: "q5", status: "error" }]), 5);
});

test("chatScrollTarget ignores switching to another saved conversation", () => {
  const previous = [{ id: 1, question: "q1", status: "done" }];
  const next = [
    { id: 7, question: "q7", status: "done" },
    { id: 8, question: "q8", status: "done" },
  ];
  assert.equal(chatScrollTarget(previous, next), null);
});

test("chatScrollTarget ignores restoring a conversation on load", () => {
  assert.equal(chatScrollTarget([], [{ id: 7, question: "q7", status: "done" }]), null);
});

test("chatScrollTarget ignores unchanged turns", () => {
  const turns = [{ id: 4, question: "q4", status: "loading" }];
  assert.equal(chatScrollTarget(turns, turns), null);
  assert.equal(
    chatScrollTarget([{ id: 4, question: "q4", status: "loading" }], [{ id: 4, question: "q4", status: "loading" }]),
    null,
  );
});

test("chatScrollTarget returns null for invalid input", () => {
  assert.equal(chatScrollTarget([], []), null);
  assert.equal(chatScrollTarget(null, [{ id: 1, question: "q1", status: "loading" }]), null);
  assert.equal(chatScrollTarget([], "x"), null);
  assert.equal(chatScrollTarget([], [null]), null);
});

test("chatScrollBehavior respects prefers-reduced-motion", () => {
  assert.equal(chatScrollBehavior(true), "auto");
  assert.equal(chatScrollBehavior(false), "smooth");
  assert.equal(chatScrollBehavior(undefined), "smooth");
});

test("ask page scrolls the new turn into view", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  for (const needle of [
    "chatScrollTarget(",
    "chatScrollBehavior(",
    "scrollIntoView",
    "chat-turn-",
    "prefers-reduced-motion",
  ]) {
    assert.ok(page.includes(needle), `ask page is missing ${needle}`);
  }
});
