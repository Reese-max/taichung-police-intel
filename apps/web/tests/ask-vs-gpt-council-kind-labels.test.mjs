import assert from "node:assert/strict";
import test from "node:test";

const { KIND_LABELS, siteRecordLines, buildJudgePrompt } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));
const { KIND_LABELS: SITE_KIND_LABELS } = await import("../lib/national-search.js");

const EXPECTED = {
  council_transcript: "議會質詢紀錄",
  council_written_interpellation: "議員書面質詢",
  council_qa: "議會質詢問答",
  stats_bulletin: "警政統計通報",
  police_press_release: "警政署新聞稿",
  fraud_statistic: "打詐執行成效",
};

test("KIND_LABELS covers council and police statistics kinds and stays frozen", () => {
  for (const [kind, label] of Object.entries(EXPECTED)) {
    assert.equal(KIND_LABELS[kind], label);
  }
  assert.equal(Object.isFrozen(KIND_LABELS), true);
});

test("judge labels match the website labels for the same kinds", () => {
  for (const [kind, label] of Object.entries(EXPECTED)) {
    assert.equal(KIND_LABELS[kind], SITE_KIND_LABELS[kind]);
    assert.equal(SITE_KIND_LABELS[kind], label);
  }
});

test("record line shows the Chinese label for council_qa", () => {
  const lines = siteRecordLines([{ id: 5, jurisdiction: "臺中市", case_number: "第4屆第2次", event_date: "2026-10-01", title: "詐騙防制", official_url: "https://example.org/5", kind: "council_qa", outcome: "警察局答復將加強宣導" }]);
  assert.deepEqual(lines, ["[5] 臺中市 | 第4屆第2次 | 2026-10-01 | 詐騙防制 | https://example.org/5 | 類型 議會質詢問答 | 結果 警察局答復將加強宣導"]);
});

test("record line shows the Chinese label for stats_bulletin without the raw id", () => {
  const [line] = siteRecordLines([{ id: 6, kind: "stats_bulletin" }]);
  assert.ok(line.endsWith(" | 類型 警政統計通報"));
  assert.ok(!line.includes("stats_bulletin"));
});

test("judge prompt shows the Chinese label for council_written_interpellation", () => {
  const prompt = buildJudgePrompt({ question: "q", site: { records: [{ id: 7, kind: "council_written_interpellation" }] } });
  assert.ok(prompt.includes("類型 議員書面質詢"));
  assert.ok(!prompt.includes("council_written_interpellation"));
});

test("unknown kind still falls back to the raw value", () => {
  const [line] = siteRecordLines([{ id: 8, kind: "foo" }]);
  assert.ok(line.includes(" | 類型 foo"));
});
