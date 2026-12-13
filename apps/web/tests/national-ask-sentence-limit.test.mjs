import assert from "node:assert/strict";
import test from "node:test";
import { ASK_ANSWER_SENTENCE_LIMIT, validateAskAnswer } from "../lib/national-search.js";

test("ASK_ANSWER_SENTENCE_LIMIT is 1200", () => {
  assert.equal(ASK_ANSWER_SENTENCE_LIMIT, 1200);
});

test("a 700-char sentence is kept unchanged with its record_ids", () => {
  const result = validateAskAnswer({ sentences: [{ text: "字".repeat(700), record_ids: [1] }] });
  assert.deepEqual(result.sentences, [{ text: "字".repeat(700), record_ids: [1] }]);
});

test("a sentence of exactly 1200 chars is kept unchanged without ellipsis", () => {
  const result = validateAskAnswer({ sentences: [{ text: "字".repeat(1200) }] });
  assert.equal(result.sentences[0].text, "字".repeat(1200));
  assert.ok(!result.sentences[0].text.endsWith("…"));
});

test("a 1300-char sentence is cut at 1200 code points with an ellipsis", () => {
  const result = validateAskAnswer({ sentences: [{ text: "字".repeat(1300) }] });
  assert.equal(result.sentences[0].text, "字".repeat(1200) + "…");
});

test("astral characters are cut at 1200 code points without a lone surrogate", () => {
  const result = validateAskAnswer({ sentences: [{ text: "𠀋".repeat(1300) }] });
  const text = result.sentences[0].text;
  assert.equal(Array.from(text).length, 1201);
  assert.equal(text, "𠀋".repeat(1200) + "…");
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(text));
});

test("surrounding whitespace is still trimmed", () => {
  const result = validateAskAnswer({ sentences: [{ text: "  共找到 3 筆  " }] });
  assert.equal(result.sentences[0].text, "共找到 3 筆");
});
