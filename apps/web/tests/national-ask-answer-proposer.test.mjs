import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer } from "../../../workers/query-gateway/src/national-answer.js";

test("buildAskAnswer names proposer and outcome of the newest record", () => {
  const answer = buildAskAnswer([
    { id: 1, jurisdiction: "臺中市", title: "增加警力", event_date: "2026-05-02", case_number: "K-1", proposer: " 王小明, 陳大明 ", outcome: "通過" },
  ]);
  assert.equal(answer.sentences[2].text, "日期最新的一筆是臺中市「增加警力」（2026-05-02，案號 K-1，提案人 王小明, 陳大明，結果 通過）。");
  assert.ok(answer.sentences.length <= 5);
});

test("buildAskAnswer skips blank or non-string proposer and outcome", () => {
  const answer = buildAskAnswer([
    { id: 2, jurisdiction: "高雄市", title: "A", event_date: "2026-06-01", proposer: "   ", outcome: null },
    { id: 3, jurisdiction: "高雄市", title: "B", event_date: "2026-03-01", proposer: 5 },
  ]);
  assert.equal(answer.sentences[2].text, "日期最新的 2 筆：高雄市「A」（2026-06-01）；高雄市「B」（2026-03-01）。");
  assert.deepEqual(answer.sentences[2].record_ids, [2, 3]);
  assert.ok(answer.sentences.length <= 5);
});

test("buildAskAnswer truncates a proposer longer than 20 characters", () => {
  const answer = buildAskAnswer([
    { id: 4, jurisdiction: "臺中市", title: "預算案", event_date: "2026-07-01", proposer: "甲".repeat(25) },
  ]);
  assert.equal(answer.sentences[2].text, `日期最新的一筆是臺中市「預算案」（2026-07-01，提案人 ${"甲".repeat(20)}…）。`);
  assert.deepEqual(answer.sentences[2].record_ids, [4]);
  assert.ok(answer.sentences.length <= 5);
});
