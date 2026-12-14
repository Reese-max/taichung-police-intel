import assert from "node:assert/strict";
import test from "node:test";
import { trimAnswer, SITE_SENTENCE_LIMIT } from "./run.mjs";

test("a sentence with source_text is judged on the full original text", () => {
  const source_text = "警察局答復：「" + "完整內容".repeat(20) + "」。";
  const result = trimAnswer({
    as_of: "2026-12-14",
    sentences: [{ text: "警察局答復：「短」。", source_text, record_ids: [7] }],
  });
  assert.equal(result.sentences[0].text, source_text);
  assert.deepEqual(result.sentences[0].record_ids, [7]);
});

test("a sentence without source_text keeps its own text", () => {
  const text = "警察局答復：「無資料」。";
  const result = trimAnswer({ as_of: "2026-12-14", sentences: [{ text, record_ids: [1] }] });
  assert.equal(result.sentences[0].text, text);
});

test("a blank or non-string source_text keeps the sentence's own text", () => {
  const text = "警察局答復：「無資料」。";
  for (const source_text of ["   ", 5]) {
    const result = trimAnswer({ as_of: "2026-12-14", sentences: [{ text, source_text, record_ids: [] }] });
    assert.equal(result.sentences[0].text, text);
  }
});

test("a source_text longer than SITE_SENTENCE_LIMIT code points is cut to SITE_SENTENCE_LIMIT", () => {
  const source_text = "長".repeat(SITE_SENTENCE_LIMIT + 50);
  const result = trimAnswer({ as_of: "2026-12-14", sentences: [{ text: "短句。", source_text, record_ids: [] }] });
  assert.equal(Array.from(result.sentences[0].text).length, SITE_SENTENCE_LIMIT);
});

test("a sentence with empty text is still dropped even when source_text is non-empty", () => {
  const result = trimAnswer({ as_of: "2026-12-14", sentences: [{ text: "", source_text: "完整內容", record_ids: [7] }] });
  assert.equal(result.sentences.length, 0);
});

test("returned sentence objects only have text and record_ids keys", () => {
  const result = trimAnswer({
    as_of: "2026-12-14",
    sentences: [{ text: "警察局答復：「短」。", source_text: "完整內容", record_ids: [7] }],
  });
  assert.deepEqual(Object.keys(result.sentences[0]), ["text", "record_ids"]);
});
