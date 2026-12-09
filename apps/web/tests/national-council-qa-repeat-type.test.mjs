import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { councilQaRepeatSentence, REPEAT_PREFIX, REPEAT_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：詐騙", event_date: "2026-09-01", case_number: "第4屆第8次定期會 業務質詢", outcome: "x" },
  { id: 2, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：詐騙", event_date: "2026-09-10", case_number: "第4屆第8次定期會 業務質詢", outcome: "x" },
  { id: 3, kind: "council_qa", proposer: "王大明", title: "王大明議員問警察局：詐騙", event_date: "2026-09-30", case_number: "第4屆第8次定期會 市政總質詢", outcome: "x" },
  { id: 4, kind: "council_qa", proposer: "吳佩芸", title: "吳佩芸議員問警察局：酒駕", event_date: "2026-08-01", case_number: "第4屆第8次定期會 市政總質詢", outcome: "x" },
  { id: 5, kind: "council_qa", proposer: "吳佩芸", title: "吳佩芸議員問警察局：酒駕", event_date: "2026-08-20", case_number: "第4屆第8次定期會 市政總質詢", outcome: "x" },
];

test("repeat sentence limits the pool to case_number containing the asked meeting type", () => {
  assert.deepEqual(councilQaRepeatSentence(records, { meetingType: "業務質詢" }), {
    text: REPEAT_PREFIX + "（只計案號含「業務質詢」的 2 筆）王大明問「詐騙」2 次（2026-09-10、2026-09-01）。" + REPEAT_NOTE,
    record_ids: [1, 2],
  });
  assert.deepEqual(councilQaRepeatSentence(records, { meetingType: "總質詢" }), {
    text: REPEAT_PREFIX + "（只計案號含「總質詢」的 3 筆）吳佩芸問「酒駕」2 次（2026-08-20、2026-08-01）。" + REPEAT_NOTE,
    record_ids: [4, 5],
  });
});

test("repeat sentence stays unscoped without a usable meeting type", () => {
  const expected = {
    text: REPEAT_PREFIX + "王大明問「詐騙」3 次（2026-09-30、2026-09-10、2026-09-01）、吳佩芸問「酒駕」2 次（2026-08-20、2026-08-01）。" + REPEAT_NOTE,
    record_ids: [1, 2, 3, 4, 5],
  };
  for (const options of [undefined, null, { meetingType: null }, { meetingType: "工作報告" }]) {
    assert.deepEqual(councilQaRepeatSentence(records, options), expected);
  }
});

test("repeat sentence falls back to the full pool when the typed records have no repeat", () => {
  assert.deepEqual(councilQaRepeatSentence([records[0], records[2], records[3], records[4]], { meetingType: "業務質詢" }), {
    text: REPEAT_PREFIX + "王大明問「詐騙」2 次（2026-09-30、2026-09-01）、吳佩芸問「酒駕」2 次（2026-08-20、2026-08-01）。" + REPEAT_NOTE,
    record_ids: [1, 3, 4, 5],
  });
});

test("repeat sentence is null for an empty pool", () => {
  assert.equal(councilQaRepeatSentence([], { meetingType: "業務質詢" }), null);
});

test("ask handler passes the asked meeting type to the repeat sentence", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaRepeatSentence(result.records, { meetingType: meetingTypeFromQuestion(question) })"));
});
