import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatShareUrl, chatQuestionFromQuery } from "../lib/national-chat.js";

test("chatShareUrl keeps origin and path, drops other query params and the hash, and round-trips q", () => {
  const result = chatShareUrl("https://police-knowledge.pages.dev/taichung-police-intel/national/ask/?q=old&x=1#top",
    { status: "done", question: "臺中市詐騙質詢", data: {} });
  const url = new URL(result);
  assert.equal(url.origin, "https://police-knowledge.pages.dev");
  assert.equal(url.pathname, "/taichung-police-intel/national/ask/");
  assert.equal(url.hash, "");
  assert.deepEqual([...url.searchParams.keys()], ["q"]);
  assert.equal(url.searchParams.get("q"), "臺中市詐騙質詢");
  assert.equal(chatQuestionFromQuery(new URL(result).search), "臺中市詐騙質詢");
});

test("chatShareUrl uses the server's standalone rewritten question for follow-up turns", () => {
  const result = chatShareUrl("https://police-knowledge.pages.dev/taichung-police-intel/national/ask/",
    { status: "done", question: "那高雄呢？", data: { standalone_question: " 高雄市詐騙質詢 " } });
  assert.equal(new URL(result).searchParams.get("q"), "高雄市詐騙質詢");
});

test("chatShareUrl falls back to the trimmed question when standalone_question is blank", () => {
  const result = chatShareUrl("https://police-knowledge.pages.dev/taichung-police-intel/national/ask/",
    { status: "done", question: "  臺南市警政統計  ", data: { standalone_question: "  " } });
  assert.equal(new URL(result).searchParams.get("q"), "臺南市警政統計");
});

test("chatShareUrl round-trips questions with special characters", () => {
  const question = "A&B=C 50%？#1";
  const result = chatShareUrl("https://police-knowledge.pages.dev/taichung-police-intel/national/ask/",
    { status: "done", question, data: {} });
  assert.equal(new URL(result).searchParams.get("q"), question);
});

test("chatShareUrl returns an empty string for unusable turns and hrefs", () => {
  const href = "https://police-knowledge.pages.dev/taichung-police-intel/national/ask/";
  assert.equal(chatShareUrl(href, { status: "loading", question: "題目", data: {} }), "");
  assert.equal(chatShareUrl(href, { status: "error", question: "題目", data: {} }), "");
  assert.equal(chatShareUrl(href, null), "");
  assert.equal(chatShareUrl(href, { status: "done", question: "   ", data: {} }), "");
  assert.equal(chatShareUrl(href, { status: "done", question: "題".repeat(201), data: {} }), "");
  assert.equal(chatShareUrl("not a url", { status: "done", question: "題目", data: {} }), "");
  assert.equal(chatShareUrl("javascript:alert(1)", { status: "done", question: "題目", data: {} }), "");
  assert.equal(chatShareUrl(undefined, { status: "done", question: "題目", data: {} }), "");
});

test("ask page wires the per-answer share-link button without raw HTML injection", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  assert.ok(page.includes("chatShareUrl(window.location.href, turn)"));
  assert.ok(page.includes("onClick={() => copyShareLink(turn)}>複製連結</button>"));
  assert.equal(page.split('className="national-chat-action"').length - 1, 6);
  assert.ok(!page.includes("dangerouslySetInnerHTML"));
});
