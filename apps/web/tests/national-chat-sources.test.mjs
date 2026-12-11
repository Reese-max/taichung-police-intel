import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatAnswerSources } from "../lib/national-chat.js";

const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

function record(id, fields = {}) {
  return { id, title: null, authority: null, jurisdiction: null, event_date: null, official_url: null, ...fields };
}

test("chatAnswerSources numbers citations in order and dedupes markers", () => {
  const records = [record(11), record(22), record(33)];
  const answer = { sentences: [{ text: "A", record_ids: [22, 11, 22] }, { text: "B", record_ids: [11, 33] }] };
  const { sentences, sources } = chatAnswerSources(answer, records);
  assert.deepEqual(sentences, [{ text: "A", refs: [1, 2] }, { text: "B", refs: [2, 3] }]);
  assert.deepEqual(sources.map(source => source.id), [22, 11, 33]);
  assert.deepEqual(sources.map(source => source.number), [1, 2, 3]);
});

test("chatAnswerSources skips unknown ids and non-string text", () => {
  const answer = { sentences: [
    { text: "known", record_ids: [999, 1] },
    { text: "only unknown", record_ids: [999] },
    { text: "no ids" },
    { text: 42, record_ids: [1] },
  ] };
  const { sentences, sources } = chatAnswerSources(answer, [record(1)]);
  assert.deepEqual(sentences, [
    { text: "known", refs: [1] },
    { text: "only unknown", refs: [] },
    { text: "no ids", refs: [] },
    { text: "", refs: [1] },
  ]);
  assert.equal(sources.length, 1);
});

test("chatAnswerSources falls back to placeholders and trims values", () => {
  const records = [
    record(1, { jurisdiction: " 臺中市 " }),
    record(2, { title: "  質詢紀錄  ", authority: "  內政部警政署 ", event_date: " 2026-01-02 ", official_url: "https://example.gov.tw/x" }),
  ];
  const { sources } = chatAnswerSources({ sentences: [{ text: "A", record_ids: [1, 2] }] }, records);
  assert.deepEqual(sources[0], { number: 1, id: 1, title: "標題未提供", authority: "臺中市", dateLabel: "官方未提供日期", url: null });
  assert.deepEqual(sources[1], { number: 2, id: 2, title: "質詢紀錄", authority: "內政部警政署", dateLabel: "2026-01-02", url: "https://example.gov.tw/x" });
});

test("chatAnswerSources reports 機關未提供 without authority or jurisdiction", () => {
  const { sources } = chatAnswerSources({ sentences: [{ text: "A", record_ids: [1] }] }, [record(1)]);
  assert.equal(sources[0].authority, "機關未提供");
});

test("chatAnswerSources caps the source list at 20", () => {
  const records = Array.from({ length: 25 }, (_, index) => record(index + 1));
  const answer = { sentences: [{ text: "A", record_ids: records.map(row => row.id) }] };
  const { sentences, sources } = chatAnswerSources(answer, records);
  assert.equal(sources.length, 20);
  assert.deepEqual(sentences[0].refs, Array.from({ length: 20 }, (_, index) => index + 1));
});

test("chatAnswerSources returns an empty result for invalid answers", () => {
  const empty = { sentences: [], sources: [] };
  assert.deepEqual(chatAnswerSources(null, []), empty);
  assert.deepEqual(chatAnswerSources({ sentences: [] }, []), empty);
  assert.deepEqual(chatAnswerSources({ sentences: "x" }, null), empty);
});

test("ask page renders numbered citation markers and a source list", () => {
  for (const needle of [
    "chatAnswerSources(",
    "national-chat-sources",
    "#chat-source-",
    "官方原文",
    "官方連結無法驗證",
    'rel="noopener noreferrer"',
  ]) {
    assert.ok(askPage.includes(needle), `ask page is missing ${needle}`);
  }
  assert.ok(!askPage.includes("dangerouslySetInnerHTML"));
});
