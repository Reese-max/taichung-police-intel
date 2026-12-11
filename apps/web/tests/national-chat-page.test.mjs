import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS, shouldSubmitOnKey, chatQuestionFromQuery, chatHistory } from "../lib/national-chat.js";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");

test("shouldSubmitOnKey submits only on a plain Enter", () => {
  assert.equal(shouldSubmitOnKey({ key: "Enter" }), true);
  assert.equal(shouldSubmitOnKey({ key: "Enter", shiftKey: true }), false);
  assert.equal(shouldSubmitOnKey({ key: "Enter", isComposing: true }), false);
  assert.equal(shouldSubmitOnKey({ key: "Enter", keyCode: 229 }), false);
  assert.equal(shouldSubmitOnKey({ key: "a" }), false);
  assert.equal(shouldSubmitOnKey(null), false);
});

test("chatQuestionFromQuery reads a safe q parameter", () => {
  assert.equal(chatQuestionFromQuery("?q=%E8%A9%90%E9%A8%99"), "詐騙");
  assert.equal(chatQuestionFromQuery("q=%20abc%20"), "abc");
  assert.equal(chatQuestionFromQuery("?q=%20%20"), "");
  assert.equal(chatQuestionFromQuery(`?q=${"a".repeat(201)}`), "");
  assert.equal(chatQuestionFromQuery("?ask=abc"), "");
  assert.equal(chatQuestionFromQuery(undefined), "");
});

test("chatHistory keeps the last three done turns", () => {
  const turns = [
    { question: "Q1", status: "done", data: null },
    { question: "Q2", status: "done", data: null },
    { question: "Q3", status: "done", data: { standalone_question: "S3" } },
    { question: "Q4", status: "done", data: null },
    { question: "QX", status: "error", data: null },
    { question: "QL", status: "loading", data: null },
  ];
  assert.deepEqual(chatHistory(turns), ["Q2", "S3", "Q4"]);
  assert.deepEqual(chatHistory([]), []);
  assert.deepEqual(chatHistory(null), []);
});

test("starter questions mirror the national page examples in order", () => {
  const start = page.indexOf("const EXAMPLE_QUESTIONS = [");
  assert.notEqual(start, -1);
  const block = page.slice(start, page.indexOf("];", start));
  const questions = [...block.matchAll(/question: "([^"]+)"/g)].map(match => match[1]);
  assert.equal(questions.length, CHAT_STARTER_QUESTIONS.length);
  questions.forEach((question, index) => assert.equal(CHAT_STARTER_QUESTIONS[index].question, question));
});

test("ask page wires the chat helpers and avoids raw HTML injection", () => {
  for (const needle of [
    '"use client"',
    "buildAskBody(text, history)",
    "validateAskResponse(",
    "shouldSubmitOnKey(",
    "chatQuestionFromQuery(window.location.search)",
    "<textarea",
    "CHAT_STARTER_QUESTIONS.map(",
    'aria-live="polite"',
    'import "../national.css"',
  ]) {
    assert.ok(askPage.includes(needle), `ask page is missing ${needle}`);
  }
  assert.ok(!askPage.includes("dangerouslySetInnerHTML"));
});

test("chat composer is fixed to the bottom with safe-area padding", () => {
  assert.ok(css.includes(".national-chat-composer"));
  assert.ok(css.includes("env(safe-area-inset-bottom)"));
});
