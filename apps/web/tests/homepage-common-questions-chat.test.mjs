import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildChatPath } from "../lib/national-search.js";
import { chatQuestionFromQuery } from "../lib/national-chat.js";

const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");

test("buildChatPath builds a trimmed /national/ask/?q= deep link", () => {
  assert.equal(buildChatPath("  酒駕 取締？ "), "/national/ask/?q=" + encodeURIComponent("酒駕 取締？"));
});

test("buildChatPath round-trips through chatQuestionFromQuery", () => {
  const q = "臺中市 酒駕&詐騙？";
  assert.equal(chatQuestionFromQuery(buildChatPath(q).slice("/national/ask/".length)), q);
});

test("buildChatPath rejects invalid questions like chatQuestionFromQuery", () => {
  for (const value of ["", "   ", null, 5, "a".repeat(201), "a\0b"]) {
    assert.equal(buildChatPath(value), "", `rejects ${JSON.stringify(value)}`);
  }
  assert.notEqual(buildChatPath("a".repeat(200)), "");
});

test("homepage common-questions row links to the chat page", () => {
  assert.ok(frame.includes("href={buildChatPath(item.question)}"), "frame uses buildChatPath for common questions");
  assert.ok(!frame.includes("href={buildAskPath(item.question)}"), "frame no longer uses buildAskPath for common questions");
});
