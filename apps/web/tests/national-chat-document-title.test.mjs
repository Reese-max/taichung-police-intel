import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { CHAT_DOCUMENT_TITLE, chatDocumentTitle } from "../lib/national-chat-store.js";

const layout = await readFile(new URL("../app/national/ask/layout.js", import.meta.url), "utf8");
const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("CHAT_DOCUMENT_TITLE matches the layout metadata title", () => {
  assert.equal(CHAT_DOCUMENT_TITLE, "問一句｜警察工作知識查詢");
  assert.ok(layout.includes('title: "問一句｜警察工作知識查詢"'));
});

test("chatDocumentTitle falls back to the static title without a usable question", () => {
  assert.equal(chatDocumentTitle([]), CHAT_DOCUMENT_TITLE);
  assert.equal(chatDocumentTitle(null), CHAT_DOCUMENT_TITLE);
  assert.equal(chatDocumentTitle("x"), CHAT_DOCUMENT_TITLE);
  assert.equal(chatDocumentTitle([{ question: "   " }]), CHAT_DOCUMENT_TITLE);
});

test("chatDocumentTitle uses the first non-empty question", () => {
  const turns = [
    { id: 1, question: "  臺中市詐騙質詢  ", status: "done" },
    { id: 2, question: "那高雄呢？", status: "done" },
  ];
  assert.equal(chatDocumentTitle(turns), "臺中市詐騙質詢｜問一句｜警察工作知識查詢");
  assert.equal(chatDocumentTitle([{ question: "" }, { question: "第二題" }]), "第二題｜問一句｜警察工作知識查詢");
});

test("chatDocumentTitle cuts the question to 30 characters", () => {
  const long = "一二三四五六七八九十".repeat(4);
  assert.equal(chatDocumentTitle([{ question: long }]), long.slice(0, 30) + "｜問一句｜警察工作知識查詢");
});

test("chatDocumentTitle collapses whitespace into single spaces", () => {
  assert.equal(chatDocumentTitle([{ question: "臺中市\n詐騙   質詢" }]), "臺中市 詐騙 質詢｜問一句｜警察工作知識查詢");
});

test("chatDocumentTitle counts a loading turn's question", () => {
  assert.equal(chatDocumentTitle([{ question: "臺中市詐騙質詢", status: "loading" }]), "臺中市詐騙質詢｜問一句｜警察工作知識查詢");
});

test("ask page wires document.title to chatDocumentTitle", () => {
  assert.ok(page.includes('chatDocumentTitle } from "../../../lib/national-chat-store.js"'));
  assert.ok(page.includes("document.title = chatDocumentTitle(turns);"));
});
