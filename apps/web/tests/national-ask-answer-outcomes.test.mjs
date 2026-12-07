import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, COUNCIL_INTERPELLATION_NOTE, DATED_ONLY_NOTE } from "../../../workers/query-gateway/src/national-answer.js";

test("buildAskAnswer summarises outcomes after the count clause", () => {
  const records = [
    { id: 1, jurisdiction: "臺中市", title: "a", event_date: "2026-05-01", outcome: "照案通過" },
    { id: 2, jurisdiction: "臺中市", title: "b", event_date: "2026-04-01", outcome: " 照案通過 " },
    { id: 3, jurisdiction: "臺中市", title: "c", event_date: "2026-03-01", outcome: "修正通過" },
    { id: 4, jurisdiction: "臺中市", title: "d", event_date: "2026-02-01" },
  ];
  const answer = buildAskAnswer(records, { total: 4, total_capped: false });
  assert.deepEqual(answer.sentences[0], {
    text: "共找到 4 筆符合條件的紀錄，本頁列出 4 筆。本頁有標示審議結果的 3 筆：照案通過 2 筆、修正通過 1 筆。",
    record_ids: [1, 2, 3, 4],
  });
  assert.ok(answer.sentences.length <= 5);
});

test("buildAskAnswer sorts outcome groups by count and caps the list at three", () => {
  const outcomes = ["保留", "通過", "通過", "退回", "撤回", "通過", "退回", "不予審議"];
  const records = outcomes.map((outcome, index) => ({ id: index + 1, jurisdiction: "臺中市", outcome }));
  const answer = buildAskAnswer(records);
  assert.equal(answer.sentences[0].text, "本頁列出 8 筆符合條件的紀錄。本頁有標示審議結果的 8 筆：通過 3 筆、退回 2 筆、保留 1 筆等 5 種結果。");
});

test("buildAskAnswer skips the outcome summary when no record has a usable outcome", () => {
  const answer = buildAskAnswer([{ id: 1, outcome: "   " }, { id: 2, outcome: null }, { id: 3, outcome: 5 }, { id: 4 }]);
  assert.equal(answer.sentences[0].text, "本頁列出 4 筆符合條件的紀錄。");
});

test("buildAskAnswer keeps the outcome summary before the dated-only and interpellation notes", () => {
  const records = [{ id: 1, jurisdiction: "臺中市", title: "a", event_date: "2026-05-01", outcome: "通過" }];
  const answer = buildAskAnswer(records, {
    total: 1,
    total_capped: false,
    filters: { jurisdiction: "臺中市", from: "2026-01-01", to: "2026-12-07" },
    asks_interpellation: true,
  });
  assert.equal(answer.sentences[0].text,
    "共找到 1 筆符合條件的紀錄，本頁列出 1 筆。本頁有標示審議結果的 1 筆：通過 1 筆。" + DATED_ONLY_NOTE + COUNCIL_INTERPELLATION_NOTE);
});

test("buildAskAnswer clips outcome labels longer than 20 characters", () => {
  const answer = buildAskAnswer([{ id: 9, outcome: "甲".repeat(25) }]);
  assert.equal(answer.sentences[0].text, "本頁列出 1 筆符合條件的紀錄。本頁有標示審議結果的 1 筆：" + "甲".repeat(20) + "… 1 筆。");
});

test("buildAskAnswer keeps the empty answer unchanged", () => {
  assert.deepEqual(buildAskAnswer([], {}), {
    as_of: null,
    sentences: [{ text: "查不到符合條件的紀錄。", record_ids: [] }],
  });
});
