import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { CHAT_STARTER_QUESTIONS } from "../lib/national-chat.js";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");

const FRAUD_STATISTIC_QUESTION = /打詐儀[錶表]板|打詐(?:執行)?成效/;
const PRESS_RELEASE_QUESTION = /新聞稿|新聞發布/;

test("chat starters list eleven questions", () => {
  assert.equal(CHAT_STARTER_QUESTIONS.length, 11);
});

test("chat starters include the NPA fraud dashboard and press release questions in order", () => {
  assert.deepEqual(CHAT_STARTER_QUESTIONS[7], { label: "打詐成效", question: "警政署打詐儀錶板最近公布了哪些執行成效？" });
  assert.deepEqual(CHAT_STARTER_QUESTIONS[8], { label: "警政署新聞稿", question: "警政署最近發布了哪些新聞稿？" });
});

test("chat starter labels are unique", () => {
  const labels = CHAT_STARTER_QUESTIONS.map(item => item.label);
  assert.equal(new Set(labels).size, labels.length);
});

test("national page examples include both new entries in order", () => {
  const start = page.indexOf("const EXAMPLE_QUESTIONS = [");
  assert.notEqual(start, -1);
  const block = page.slice(start, page.indexOf("];", start) + 2);
  const fraudLine = '  { label: "打詐成效", question: "警政署打詐儀錶板最近公布了哪些執行成效？" },';
  const pressLine = '  { label: "警政署新聞稿", question: "警政署最近發布了哪些新聞稿？" },';
  assert.ok(block.includes(fraudLine), "missing 打詐成效 entry");
  assert.ok(block.includes(pressLine), "missing 警政署新聞稿 entry");
  const statsIndex = block.indexOf('label: "警政統計"');
  const fraudIndex = block.indexOf('label: "打詐成效"');
  const pressIndex = block.indexOf('label: "警政署新聞稿"');
  assert.ok(statsIndex >= 0, 'missing label "警政統計"');
  assert.ok(fraudIndex > statsIndex, "打詐成效 must come after 警政統計");
  assert.ok(pressIndex > fraudIndex, "警政署新聞稿 must come after 打詐成效");
});

test("new questions match the gateway routing patterns", () => {
  const fraud = CHAT_STARTER_QUESTIONS.find(item => item.label === "打詐成效");
  const press = CHAT_STARTER_QUESTIONS.find(item => item.label === "警政署新聞稿");
  assert.match(fraud.question, FRAUD_STATISTIC_QUESTION);
  assert.match(press.question, PRESS_RELEASE_QUESTION);
});
