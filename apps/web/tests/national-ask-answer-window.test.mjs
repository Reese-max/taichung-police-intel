import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildAskAnswer } from "../../../workers/query-gateway/src/national-answer.js";

const records = [{ id: 1, jurisdiction: "臺中市" }, { id: 2, jurisdiction: "臺中市" }];

test("buildAskAnswer prefixes the count sentence when both dates were dropped", () => {
  const answer = buildAskAnswer(records, { total: 3, total_capped: false, dropped_range: { from: "2026-01-01", to: "2026-12-07" } });
  assert.equal(answer.sentences[0].text, "在 2026-01-01 至 2026-12-07 期間查不到符合條件的紀錄，以下改列不限日期的結果：共找到 3 筆符合條件的紀錄，本頁列出 2 筆。");
  assert.deepEqual(answer.sentences[0].record_ids, [1, 2]);
});

test("buildAskAnswer prefixes with only a dropped from date", () => {
  const answer = buildAskAnswer(records, { has_more: false, dropped_range: { from: "2026-01-01" } });
  assert.equal(answer.sentences[0].text, "在 2026-01-01 之後查不到符合條件的紀錄，以下改列不限日期的結果：本頁列出 2 筆符合條件的紀錄。");
});

test("buildAskAnswer prefixes with only a dropped to date", () => {
  const answer = buildAskAnswer(records, { dropped_range: { to: "2026-12-07" } });
  assert.ok(answer.sentences[0].text.startsWith("在 2026-12-07 之前查不到符合條件的紀錄"));
});

test("buildAskAnswer ignores an invalid dropped_range", () => {
  const baseline = buildAskAnswer(records);
  for (const dropped_range of [{ from: "bad", to: 5 }, null, []]) {
    assert.deepEqual(buildAskAnswer(records, { dropped_range }), baseline);
  }
});

test("buildAskAnswer keeps the empty answer when the list is empty", () => {
  const answer = buildAskAnswer([], { dropped_range: { from: "2026-01-01", to: "2026-12-07" } });
  assert.deepEqual(answer.sentences, [{ text: "查不到符合條件的紀錄。", record_ids: [] }]);
});

test("buildAskAnswer stays within five sentences when a dropped_range is given", () => {
  const list = [
    { id: 1, jurisdiction: "臺中市", event_date: "2026-11-01", title: "警察裝備採購案", fetched_at: "2026-12-06T00:00:00Z" },
    { id: 2, jurisdiction: "臺中市", fetched_at: "2026-12-06T00:00:00Z" },
    { id: 3, jurisdiction: "臺北市", event_date: "2026-10-05", title: "交通宣導", fetched_at: "2026-12-06T00:00:00Z" },
  ];
  const answer = buildAskAnswer(list, { dropped_range: { from: "2026-01-01", to: "2026-12-07" } });
  assert.ok(answer.sentences.length <= 5);
});

test("national-ask passes the dropped date range to buildAskAnswer", async () => {
  const source = await readFile(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("dropped_range: droppedRange"));
});
