import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer } from "../../../workers/query-gateway/src/national-answer.js";

const records = [
  { id: 1, jurisdiction: "高雄市", title: "A", event_date: "2026-06-01" },
  { id: 2, jurisdiction: "高雄市", title: "B", event_date: "2026-05-01" },
  { id: 3, jurisdiction: "臺中市", title: "C", event_date: "2026-04-01" },
  { id: 4, jurisdiction: "臺北市", title: "D", event_date: "2026-03-01" },
  { id: 5, jurisdiction: "臺北市", title: "E", event_date: "2026-02-01" },
  { id: 6, jurisdiction: "新北市", title: "F", event_date: "2026-01-01" },
];

test("buildAskAnswer names the newest dated record of each jurisdiction", () => {
  const answer = buildAskAnswer(records, { total: 6, total_capped: false, filters: { q: "詐騙" } });
  assert.deepEqual(answer.sentences[2], {
    text: "各轄區日期最新的一筆：高雄市「A」（2026-06-01）；臺中市「C」（2026-04-01）；臺北市「D」（2026-03-01）。",
    record_ids: [1, 3, 4],
  });
});

test("buildAskAnswer keeps per-jurisdiction picks under a region filter", () => {
  const answer = buildAskAnswer(records, { total: 6, total_capped: false, filters: { q: "詐騙", region: "six" } });
  assert.deepEqual(answer.sentences[2], {
    text: "各轄區日期最新的一筆：高雄市「A」（2026-06-01）；臺中市「C」（2026-04-01）；臺北市「D」（2026-03-01）。",
    record_ids: [1, 3, 4],
  });
});

test("buildAskAnswer keeps the newest-3 sentence for a single-jurisdiction filter", () => {
  const answer = buildAskAnswer(records, { total: 6, total_capped: false, filters: { q: "詐騙", jurisdiction: "高雄市" } });
  assert.equal(answer.sentences[2].text, "日期最新的 3 筆：高雄市「A」（2026-06-01）；高雄市「B」（2026-05-01）；臺中市「C」（2026-04-01）。");
});

test("buildAskAnswer keeps the newest-3 sentence without filters", () => {
  const answer = buildAskAnswer(records, { total: 6, total_capped: false });
  assert.ok(answer.sentences[2].text.startsWith("日期最新的 3 筆："));
});

test("buildAskAnswer keeps the newest-N sentence when all dated records share a jurisdiction", () => {
  const answer = buildAskAnswer(records.slice(0, 2), { total: 2, total_capped: false, filters: { q: "詐騙" } });
  assert.equal(answer.sentences[2].text, "日期最新的 2 筆：高雄市「A」（2026-06-01）；高雄市「B」（2026-05-01）。");
});

test("buildAskAnswer still reports undated records after the per-jurisdiction sentence", () => {
  const answer = buildAskAnswer(
    [records[0], records[2], { id: 7, jurisdiction: "臺南市", title: "G", event_date: null }],
    { total: 3, total_capped: false, filters: { q: "詐騙" } });
  assert.equal(answer.sentences[2].text, "各轄區日期最新的一筆：高雄市「A」（2026-06-01）；臺中市「C」（2026-04-01）。");
  assert.deepEqual(answer.sentences[3], { text: "其中 1 筆沒有標示日期。", record_ids: [7] });
});
