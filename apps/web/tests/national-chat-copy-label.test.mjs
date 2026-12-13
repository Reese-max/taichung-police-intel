import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatCopyButtonLabel } from "../lib/national-chat.js";

test("chatCopyButtonLabel names the turn number and trimmed question", () => {
  assert.equal(chatCopyButtonLabel("臺中市詐騙質詢", 0), "複製第 1 題「臺中市詐騙質詢」的回答與出處");
  assert.equal(chatCopyButtonLabel("  那高雄呢？  ", 2), "複製第 3 題「那高雄呢？」的回答與出處");
  assert.equal(chatCopyButtonLabel("第一行\n  第二行", 1), "複製第 2 題「第一行 第二行」的回答與出處");
});

test("chatCopyButtonLabel truncates questions longer than 20 characters", () => {
  assert.equal(
    chatCopyButtonLabel("一二三四五六七八九十一二三四五六七八九十一二三四五", 0),
    "複製第 1 題「一二三四五六七八九十一二三四五六七八九十…」的回答與出處"
  );
  assert.equal(
    chatCopyButtonLabel("一二三四五六七八九十一二三四五六七八九十", 0),
    "複製第 1 題「一二三四五六七八九十一二三四五六七八九十」的回答與出處"
  );
});

test("chatCopyButtonLabel falls back for empty or non-string questions", () => {
  assert.equal(chatCopyButtonLabel("   ", 0), "複製第 1 題的回答與出處");
  assert.equal(chatCopyButtonLabel(null, 0), "複製第 1 題的回答與出處");
});

test("chatCopyButtonLabel falls back for invalid indexes", () => {
  assert.equal(chatCopyButtonLabel("問題", -1), "複製回答與出處");
  assert.equal(chatCopyButtonLabel("問題", 1.5), "複製回答與出處");
  assert.equal(chatCopyButtonLabel("問題", undefined), "複製回答與出處");
});

test("every chatCopyButtonLabel starts with the visible text 複製", () => {
  const labels = [
    chatCopyButtonLabel("臺中市詐騙質詢", 0),
    chatCopyButtonLabel("  那高雄呢？  ", 2),
    chatCopyButtonLabel("第一行\n  第二行", 1),
    chatCopyButtonLabel("一二三四五六七八九十一二三四五六七八九十一二三四五", 0),
    chatCopyButtonLabel("   ", 0),
    chatCopyButtonLabel(null, 0),
    chatCopyButtonLabel("問題", -1),
    chatCopyButtonLabel("問題", 1.5),
    chatCopyButtonLabel("問題", undefined),
  ];
  for (const label of labels) assert.ok(label.startsWith("複製"), label);
});

test("ask page gives each copy button an accessible name without raw HTML injection", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  assert.ok(page.includes('aria-label={chatCopyButtonLabel(turn.question, index)} className="national-chat-action" onClick={() => copyTurn(turn)}>複製</button>'));
  const importLine = page.split("\n").find(line => line.includes('} from "../../../lib/national-chat.js";'));
  assert.ok(importLine && importLine.includes("chatCopyButtonLabel"), "national-chat.js import is missing chatCopyButtonLabel");
  assert.ok(!page.includes("dangerouslySetInnerHTML"));
});
