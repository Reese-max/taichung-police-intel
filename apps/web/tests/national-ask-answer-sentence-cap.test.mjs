import assert from "node:assert/strict";
import test from "node:test";
import { validateAskAnswer, validateAskResponse } from "../lib/national-search.js";
import { chatAnswerSections } from "../lib/national-chat.js";

const base = {
  parser: { kind: "rules" },
  filters: { q: "詐騙" },
  notice: "x",
  records: [{ id: 1, title: "t", official_url: "https://example.org/1" }],
};

test("validateAskAnswer keeps up to 12 sentences with order and record_ids", () => {
  const result = validateAskAnswer({
    sentences: Array.from({ length: 7 }, (_, index) => ({
      text: `第 ${index + 1} 句`,
      record_ids: [index + 1],
    })),
  });
  assert.equal(result.sentences.length, 7);
  assert.deepEqual(
    result.sentences.map(sentence => sentence.text),
    Array.from({ length: 7 }, (_, index) => `第 ${index + 1} 句`),
  );
  assert.deepEqual(
    result.sentences.map(sentence => sentence.record_ids),
    Array.from({ length: 7 }, (_, index) => [index + 1]),
  );
});

test("validateAskAnswer caps at 12 sentences", () => {
  const result = validateAskAnswer({
    sentences: Array.from({ length: 15 }, (_, index) => ({ text: `第 ${index + 1} 句` })),
  });
  assert.equal(result.sentences.length, 12);
  assert.equal(result.sentences[11].text, "第 12 句");
});

test("validateAskResponse keeps the count and sync tail sentences", () => {
  const sentences = Array.from({ length: 6 }, (_, index) => ({ text: `說明 ${index + 1}` }));
  sentences.push({ text: "共找到 1 筆紀錄。" });
  sentences.push({ text: "這些紀錄最近一次同步於 2026-12-10。" });
  const result = validateAskResponse({ ...base, answer: { sentences } });
  assert.equal(result.answer.sentences.length, 8);
  assert.equal(result.answer.sentences[6].text, "共找到 1 筆紀錄。");
  assert.equal(result.answer.sentences[7].text, "這些紀錄最近一次同步於 2026-12-10。");

  const sections = chatAnswerSections(result.answer.sentences);
  assert.equal(sections.lead.length, 5);
  assert.equal(sections.more.length, 3);
});

test("empty-text sentences are dropped before the cap is counted", () => {
  const sentences = Array.from({ length: 12 }, (_, index) => ({ text: `第 ${index + 1} 句` }));
  sentences.push({ text: "  " });
  const result = validateAskAnswer({ sentences });
  assert.equal(result.sentences.length, 12);
});
