import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const chatSource = await readFile(new URL("../components/QueryChat.js", import.meta.url), "utf8");
const chatE2e = await readFile(new URL("../../../scripts/chat-assist-browser-e2e.mjs", import.meta.url), "utf8");
const researchE2e = await readFile(new URL("../../../scripts/research-browser-e2e.mjs", import.meta.url), "utf8");

const heading = chatSource.match(/<h2 id="pq-chat-title">([^<]+)<\/h2>/)?.[1];

test("QueryChat renders a pq-chat-title heading", () => {
  assert.ok(heading, "pq-chat-title h2 text found in QueryChat.js");
});

test("browser e2e scripts use the current chat heading", () => {
  assert.ok(chatE2e.includes(heading), "chat-assist-browser-e2e.mjs waits for the QueryChat heading text");
  assert.ok(researchE2e.includes(heading), "research-browser-e2e.mjs asserts on the QueryChat heading text");
});

test("browser e2e scripts no longer reference the retired brand", () => {
  assert.ok(!chatE2e.includes("問議政雷達"));
  assert.ok(!researchE2e.includes("問議政雷達"));
});
