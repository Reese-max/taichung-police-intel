import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { buildChatPath } from "../lib/national-search.js";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");

test("national page links the 一句話答案 block to the chat page", () => {
  assert.ok(page.includes('import Link from "next/link";'), "page.js imports next/link");

  const searchLibImport = page.split("\n").find(line => line.trimEnd().endsWith('from "../../lib/national-search.js";'));
  assert.ok(searchLibImport, "page.js has a national-search.js import line");
  assert.ok(searchLibImport.includes("buildChatPath"), "national-search.js import includes buildChatPath");

  assert.ok(
    page.includes("buildChatPath(results.standalone_question || results.question)"),
    "chatPath uses the standalone question when present",
  );
  assert.ok(page.includes('className="national-answer-chat"'), "answer block renders the chat link paragraph");
  assert.ok(page.includes("<Link href={chatPath}>"), "chat link uses next/link so basePath is applied");
  assert.ok(page.includes("到對話頁繼續追問"), "chat link carries the follow-up label");

  const copyIndex = page.indexOf("national-answer-copy");
  const chatIndex = page.indexOf("national-answer-chat");
  assert.ok(copyIndex >= 0 && chatIndex > copyIndex, "chat link sits after the copy button");

  assert.ok(page.includes("setResults({ ...data, filters })"), "setResults call is unchanged");
});

test("buildChatPath encodes the question for /national/ask/", () => {
  assert.equal(
    buildChatPath("  臺中市詐騙質詢 "),
    "/national/ask/?q=" + encodeURIComponent("臺中市詐騙質詢"),
  );
  assert.equal(buildChatPath(""), "");
});
