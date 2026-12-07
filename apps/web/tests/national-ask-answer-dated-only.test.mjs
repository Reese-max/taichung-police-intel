import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, COUNCIL_INTERPELLATION_NOTE, DATED_ONLY_NOTE } from "../../../workers/query-gateway/src/national-answer.js";

const records = [{ id: 1, jurisdiction: "臺南市", title: "a", event_date: "2026-11-01" }];

test("DATED_ONLY_NOTE wording", () => {
  assert.equal(DATED_ONLY_NOTE, "日期範圍只能比對有標示日期的紀錄，沒有標示日期的紀錄不計入這個筆數。");
});

test("buildAskAnswer appends the dated-only note when filters have a date range", () => {
  const answer = buildAskAnswer(records, { total: 1, total_capped: false, filters: { q: "詐騙", from: "2026-01-01", to: "2026-12-07" } });
  assert.deepEqual(answer.sentences[0], { text: "共找到 1 筆符合條件的紀錄，本頁列出 1 筆。" + DATED_ONLY_NOTE, record_ids: [1] });
});

test("buildAskAnswer appends the dated-only note when only filters.to is set", () => {
  const answer = buildAskAnswer(records, { total: 1, total_capped: false, filters: { q: "詐騙", to: "2026-12-07" } });
  assert.ok(answer.sentences[0].text.endsWith(DATED_ONLY_NOTE));
});

test("buildAskAnswer keeps the interpellation note last after the dated-only note", () => {
  const answer = buildAskAnswer(records, { total: 1, total_capped: false, asks_interpellation: true, filters: { q: "酒駕", from: "2026-01-01", to: "2026-12-07" } });
  assert.equal(answer.sentences[0].text, "共找到 1 筆符合條件的紀錄，本頁列出 1 筆。" + DATED_ONLY_NOTE + COUNCIL_INTERPELLATION_NOTE);
});

test("buildAskAnswer skips the dated-only note without a valid date in filters", () => {
  for (const filters of [{ q: "詐騙" }, { q: "詐騙", from: "2026-1-1" }, null]) {
    const answer = buildAskAnswer(records, { total: 1, total_capped: false, filters });
    assert.ok(!answer.sentences[0].text.includes(DATED_ONLY_NOTE));
  }
});

test("buildAskAnswer skips the dated-only note when the date range was dropped", () => {
  const answer = buildAskAnswer(records, { total: 1, total_capped: false, dropped_range: { from: "2026-01-01", to: "2026-12-07" }, filters: { q: "x", from: "2026-01-01" } });
  assert.ok(answer.sentences[0].text.startsWith("在 2026-01-01 至 2026-12-07 期間查不到"));
  assert.ok(!answer.sentences[0].text.includes(DATED_ONLY_NOTE));
});

test("buildAskAnswer does not add the dated-only note to the empty answer", () => {
  const answer = buildAskAnswer([], { filters: { q: "x", from: "2026-01-01" } });
  assert.equal(answer.sentences.length, 1);
  assert.ok(!answer.sentences[0].text.includes(DATED_ONLY_NOTE));
});

test("buildAskAnswer keeps the same sentence count with and without a date filter", () => {
  const dated = buildAskAnswer(records, { filters: { q: "x", from: "2026-01-01" } });
  const undated = buildAskAnswer(records, { filters: { q: "x" } });
  assert.equal(dated.sentences.length, undated.sentences.length);
});
