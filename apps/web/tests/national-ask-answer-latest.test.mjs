import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer } from "../../../workers/query-gateway/src/national-answer.js";

test("buildAskAnswer names up to three newest dated records", () => {
  const answer = buildAskAnswer([
    { id: 1, jurisdiction: "高雄市", title: "詐騙防制A", event_date: "2026-01-01" },
    { id: 2, jurisdiction: "高雄市", title: "詐騙防制B", event_date: "2026-06-01", case_number: "K-9" },
    { id: 3, jurisdiction: "高雄市", title: "詐騙防制C", event_date: "2026-03-01T00:00:00Z" },
    { id: 4, jurisdiction: "高雄市", title: "詐騙防制D", event_date: "2025-12-31" },
    { id: 5, jurisdiction: "高雄市", title: "詐騙防制E" },
  ]);
  assert.deepEqual(answer.sentences[2], {
    text: "日期最新的 3 筆：高雄市「詐騙防制B」（2026-06-01，案號 K-9）；高雄市「詐騙防制C」（2026-03-01）；高雄市「詐騙防制A」（2026-01-01）。",
    record_ids: [2, 3, 1],
  });
  assert.deepEqual(answer.sentences[3], { text: "其中 1 筆沒有標示日期。", record_ids: [5] });
  assert.ok(answer.sentences.length <= 5);
});

test("buildAskAnswer keeps input order for records with the same date", () => {
  const answer = buildAskAnswer([
    { id: 7, jurisdiction: "臺北市", title: "x", event_date: "2026-02-02" },
    { id: 8, jurisdiction: "臺北市", title: "y", event_date: "2026-02-02" },
  ]);
  assert.equal(answer.sentences[2].text, "日期最新的 2 筆：臺北市「x」（2026-02-02）；臺北市「y」（2026-02-02）。");
  assert.deepEqual(answer.sentences[2].record_ids, [7, 8]);
  assert.ok(answer.sentences.length <= 5);
});

test("buildAskAnswer keeps the single-record sentence for one dated record", () => {
  const answer = buildAskAnswer([
    { id: 9, jurisdiction: "臺中市", title: "警力增補", event_date: "2026-05-02" },
  ]);
  assert.equal(answer.sentences[2].text, "日期最新的一筆是臺中市「警力增補」（2026-05-02）。");
  assert.ok(answer.sentences.length <= 5);
});
