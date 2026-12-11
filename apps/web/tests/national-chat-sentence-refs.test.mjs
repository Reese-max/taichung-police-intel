import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatSentenceRefs } from "../lib/national-chat.js";

const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("chatSentenceRefs shows at most 3 refs and counts the rest", () => {
  assert.deepEqual(chatSentenceRefs([1, 2, 3, 4, 5]), { shown: [1, 2, 3], hiddenCount: 2 });
});

test("chatSentenceRefs keeps every ref when under the limit", () => {
  assert.deepEqual(chatSentenceRefs([1, 2]), { shown: [1, 2], hiddenCount: 0 });
  assert.deepEqual(chatSentenceRefs([]), { shown: [], hiddenCount: 0 });
});

test("chatSentenceRefs honors a positive integer limit", () => {
  assert.deepEqual(chatSentenceRefs([1, 2, 3], 1), { shown: [1], hiddenCount: 2 });
});

test("chatSentenceRefs falls back to 3 for invalid limits", () => {
  for (const limit of [0, -1, 2.5, "3"]) {
    assert.deepEqual(chatSentenceRefs([1, 2, 3, 4], limit), { shown: [1, 2, 3], hiddenCount: 1 }, `limit ${limit}`);
  }
});

test("chatSentenceRefs returns empty for non-array refs", () => {
  assert.deepEqual(chatSentenceRefs(null), { shown: [], hiddenCount: 0 });
  assert.deepEqual(chatSentenceRefs("x"), { shown: [], hiddenCount: 0 });
});

test("chatSentenceRefs does not mutate the input array", () => {
  const refs = [1, 2, 3, 4, 5];
  chatSentenceRefs(refs);
  assert.equal(refs.length, 5);
  assert.deepEqual(refs, [1, 2, 3, 4, 5]);
});

test("ask page caps sentence markers and links the rest to the source list", () => {
  for (const needle of ["chatSentenceRefs(", "筆來源", "#chat-sources-", "#chat-source-"]) {
    assert.ok(askPage.includes(needle), `ask page is missing ${needle}`);
  }
  assert.ok(!askPage.includes("dangerouslySetInnerHTML"));
});
