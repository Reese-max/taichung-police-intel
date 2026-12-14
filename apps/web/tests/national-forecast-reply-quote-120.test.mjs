import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { councilQaAnswerTimelineSentence, councilQaTermAnswerSentence } from "../../../workers/query-gateway/src/national-forecast.js";

test("timeline sentence quotes police replies up to 120 characters", () => {
  const records = [
    { id: 1, kind: "council_qa", outcome: "字".repeat(130), event_date: "2026-01-01" },
    { id: 2, kind: "council_qa", outcome: "簡短答復", event_date: "2026-02-01" },
  ];
  const result = councilQaAnswerTimelineSentence(records);
  assert.ok(result.text.includes(`「${"字".repeat(120)}…」`));
  assert.ok(!result.text.includes("字".repeat(121)));
});

test("timeline sentence does not ellipsize a 100-character reply", () => {
  const records = [
    { id: 1, kind: "council_qa", outcome: "答".repeat(100), event_date: "2026-01-01" },
    { id: 2, kind: "council_qa", outcome: "簡短答復", event_date: "2026-02-01" },
  ];
  const result = councilQaAnswerTimelineSentence(records);
  assert.ok(result.text.includes(`「${"答".repeat(100)}」`));
});

test("term answer sentence quotes each term's latest reply up to 120 characters", () => {
  const records = [
    { id: 1, kind: "council_qa", case_number: "第3屆第1次定期會", outcome: "甲".repeat(130), event_date: "2022-05-01" },
    { id: 2, kind: "council_qa", case_number: "第4屆第1次定期會", outcome: "乙".repeat(130), event_date: "2026-05-01" },
  ];
  const result = councilQaTermAnswerSentence(records);
  assert.ok(result !== null);
  assert.ok(result.text.includes(`「${"甲".repeat(120)}…」`));
  assert.ok(result.text.includes(`「${"乙".repeat(120)}…」`));
  assert.ok(!result.text.includes("甲".repeat(121)));
});

test("clip40 stays defined for titles and other clipped fields", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-forecast.js", import.meta.url), "utf8");
  assert.ok(source.includes("const clip40 ="));
});
