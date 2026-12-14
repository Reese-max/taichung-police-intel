import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatPlainText } from "../lib/national-chat.js";

const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("chatPlainText rewrites page-centric lead sentences for the chat bubble", () => {
  assert.equal(chatPlainText("本頁有 12 筆議會質詢問答。"), "這次查到 12 筆議會質詢問答。");
  assert.equal(chatPlainText("本頁含 3 筆議案。"), "這次查到 3 筆議案。");
  assert.equal(chatPlainText("本頁列出 20 筆，共找到 35 筆。"), "這次列出 20 筆，共找到 35 筆。");
  assert.equal(chatPlainText("依本頁質詢問答排序，議員較常問警察局的警政詞：詐騙。"), "依這次查到的質詢問答排序，議員較常問警察局的警政詞：詐騙。");
});

test("chatPlainText keeps quoted official text unchanged", () => {
  assert.equal(chatPlainText("答「以本頁所列為準」，本頁紀錄都沒有標示日期。"), "答「以本頁所列為準」，這次查到的紀錄都沒有標示日期。");
  assert.equal(chatPlainText("本頁有 2 筆「本頁未完"), "這次查到 2 筆「本頁未完");
});

test("chatPlainText leaves text without 本頁 unchanged and rejects non-strings", () => {
  assert.equal(chatPlainText("共找到 5 筆。"), "共找到 5 筆。");
  assert.equal(chatPlainText(null), "");
  assert.equal(chatPlainText(5), "");
});

test("ask page renders answer sentences through chatPlainText", () => {
  assert.ok(askPage.includes("chatPlainText(sentence.text)"), "ask page does not pass sentence.text through chatPlainText");
  const importLine = askPage.split("\n").find(line => line.includes("../../../lib/national-chat.js"));
  assert.ok(importLine, "ask page has no import from ../../../lib/national-chat.js");
  assert.ok(importLine.includes("chatPlainText"), "national-chat.js import line is missing chatPlainText");
});
