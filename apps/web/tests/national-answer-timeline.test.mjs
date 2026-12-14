import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { councilQaAnswerTimelineSentence, TIMELINE_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

test("timeline sentence lists police answers oldest first", () => {
  const records = [
    { id: 1, kind: "council_qa", proposer: "王明哲", authority: "臺中市政府警察局", outcome: "本局會後提供統計資料。", event_date: "2026-06-01" },
    { id: 2, kind: "council_qa", proposer: "李大華", outcome: "  已增設監視器 120 支。 ", event_date: "2025-03-01T00:00:00" },
    { id: 3, kind: "council_qa", authority: " 交通警察大隊 ", outcome: "持續加強取締。", event_date: "2026-01-10" },
    { id: 4, kind: "bill", outcome: "通過", event_date: "2024-01-01" },
    { id: 5, kind: "council_qa", outcome: "未標日期", event_date: null },
    { id: 6, kind: "council_qa", outcome: "  ", event_date: "2024-05-05" },
  ];
  assert.deepEqual(councilQaAnswerTimelineSentence(records), {
    text: "警察局答復時間軸（依日期由舊到新，共 3 筆）：2025-03-01 李大華議員問，警察局答「已增設監視器 120 支。」；2026-01-10 交通警察大隊答「持續加強取締。」；2026-06-01 王明哲議員問，臺中市政府警察局答「本局會後提供統計資料。」。" + TIMELINE_NOTE,
    record_ids: [2, 3, 1],
  });
});

test("timeline sentence collapses the middle when more than four records", () => {
  const records = [6, 5, 4, 3, 2, 1].map(id => ({
    id, kind: "council_qa", outcome: "答" + id, event_date: `2026-0${id}-01`,
  }));
  const result = councilQaAnswerTimelineSentence(records);
  assert.match(result.text, /共 6 筆/);
  assert.match(result.text, /；…中間另有 2 筆…；/);
  assert.deepEqual(result.record_ids, [1, 2, 5, 6]);
});

test("timeline sentence clips long answers to 120 characters", () => {
  const records = [
    { id: 1, kind: "council_qa", outcome: "字".repeat(130), event_date: "2026-01-01" },
    { id: 2, kind: "council_qa", outcome: "簡短答復", event_date: "2026-02-01" },
  ];
  const result = councilQaAnswerTimelineSentence(records);
  assert.match(result.text, new RegExp(`「${"字".repeat(120)}…」`));
});

test("timeline sentence is null without two distinct dates", () => {
  assert.equal(councilQaAnswerTimelineSentence(null), null);
  assert.equal(councilQaAnswerTimelineSentence([]), null);
  assert.equal(councilQaAnswerTimelineSentence([
    { id: 1, kind: "council_qa", outcome: "只有一天", event_date: "2026-01-01" },
  ]), null);
  assert.equal(councilQaAnswerTimelineSentence([
    { id: 1, kind: "council_qa", outcome: "同一天甲", event_date: "2026-01-01" },
    { id: 2, kind: "council_qa", outcome: "同一天乙", event_date: "2026-01-01T08:00:00" },
  ]), null);
});

test("ask handler inserts the answer timeline sentence", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaAnswerTimelineSentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
