import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chatAnswerNotes } from "../lib/national-chat.js";

const askPage = readFileSync(fileURLToPath(new URL("../app/national/ask/page.js", import.meta.url)), "utf8");

test("chatAnswerNotes reports the rewritten question and the llm kind label", () => {
  assert.deepEqual(
    chatAnswerNotes("那高雄呢？", {
      standalone_question: "高雄市詐騙質詢",
      answer: { kind: "llm", sentences: [] },
    }),
    { understood: "已理解為：「高雄市詐騙質詢」", kindLabel: "AI 整理（已逐句核對）" },
  );
});

test("chatAnswerNotes leaves understood empty when the rewrite equals the question", () => {
  assert.equal(chatAnswerNotes("臺中市詐騙質詢", {
    standalone_question: "臺中市詐騙質詢",
  }).understood, "");
  assert.equal(chatAnswerNotes("臺中市詐騙質詢", {
    standalone_question: " 臺中市詐騙質詢 ",
  }).understood, "");
});

test("chatAnswerNotes labels template answers and skips missing kinds", () => {
  assert.equal(chatAnswerNotes("q", { answer: { kind: "template", sentences: [] } }).kindLabel, "範本回答");
  assert.equal(chatAnswerNotes("q", { answer: { sentences: [] } }).kindLabel, "");
  assert.equal(chatAnswerNotes("q", { answer: null }).kindLabel, "");
});

test("chatAnswerNotes returns empty notes for non-object data", () => {
  assert.deepEqual(chatAnswerNotes("q", null), { understood: "", kindLabel: "" });
  assert.deepEqual(chatAnswerNotes("q", undefined), { understood: "", kindLabel: "" });
  assert.deepEqual(chatAnswerNotes("q", 5), { understood: "", kindLabel: "" });
});

test("ask page renders the understood note and the answer kind label", () => {
  assert.ok(askPage.includes("chatAnswerNotes(turn.question, turn.data)"));
  assert.ok(askPage.includes("national-chat-understood"));
  assert.ok(askPage.includes("national-chat-kind"));
});
