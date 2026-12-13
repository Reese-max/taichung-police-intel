import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatDraftAfterSend } from "../lib/national-chat.js";

test("chatDraftAfterSend clears the draft when it matches the sent question", () => {
  assert.equal(chatDraftAfterSend("臺中市詐騙質詢", "臺中市詐騙質詢"), "");
  assert.equal(chatDraftAfterSend("  臺中市詐騙質詢 ", "臺中市詐騙質詢"), "");
});

test("chatDraftAfterSend keeps the draft when a different question was sent", () => {
  assert.equal(chatDraftAfterSend("高雄 酒駕", "本局怎麼答"), "高雄 酒駕");
});

test("chatDraftAfterSend keeps an empty draft empty", () => {
  assert.equal(chatDraftAfterSend("", "本局怎麼答"), "");
});

test("chatDraftAfterSend tolerates non-string inputs", () => {
  assert.equal(chatDraftAfterSend(undefined, "x"), "");
  assert.equal(chatDraftAfterSend("abc", undefined), "abc");
});

test("ask page only clears the draft when it equals the sent question", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  assert.ok(page.includes("setDraft(current => chatDraftAfterSend(current, text))"));
  const askBody = page.slice(page.indexOf("async function ask("), page.indexOf("function stopAsking"));
  assert.ok(!askBody.includes('setDraft("")'));
});
