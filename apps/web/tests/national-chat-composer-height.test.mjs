import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatComposerHeight } from "../lib/national-chat.js";

test("chatComposerHeight returns null when the draft is empty or invalid", () => {
  assert.equal(chatComposerHeight("", 300), null);
  assert.equal(chatComposerHeight(undefined, 50), null);
  assert.equal(chatComposerHeight("abc", 0), null);
  assert.equal(chatComposerHeight("abc", NaN), null);
});

test("chatComposerHeight rounds up and clamps to the max height", () => {
  assert.equal(chatComposerHeight("abc", 60), 60);
  assert.equal(chatComposerHeight("abc", 59.2), 60);
  assert.equal(chatComposerHeight("abc", 400), 160);
  assert.equal(chatComposerHeight("abc", 400, 100), 100);
  assert.equal(chatComposerHeight("abc", 400, -1), 160);
});

test("ask page sizes the composer from the draft effect", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  assert.ok(page.includes("chatComposerHeight(draft, el.scrollHeight)"));
  assert.ok(page.includes("}, [draft]);"));
  assert.ok(!page.includes("Math.min(el.scrollHeight, 160)"));
});
