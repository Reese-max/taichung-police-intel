import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, describeFilters } from "../../../workers/query-gateway/src/national-answer.js";

test("describeFilters names the record type for stats_bulletin and police_press_release", () => {
  assert.equal(
    describeFilters({ kind: "police_press_release" }),
    "查詢條件：轄區不限、類型 警政署新聞稿");
  assert.equal(
    describeFilters({ q: "詐騙", kind: "stats_bulletin" }),
    "查詢條件：關鍵字「詐騙」、轄區不限、類型 警政統計通報");
  assert.equal(
    describeFilters({ kind: "police_press_release", from: "2026-11-01" }),
    "查詢條件：轄區不限、日期 2026-11-01 起、類型 警政署新聞稿");
});

test("describeFilters adds nothing for other or non-string kinds", () => {
  assert.equal(describeFilters({ kind: "bill" }), "查詢條件：轄區不限");
  assert.equal(describeFilters({ kind: 5 }), "查詢條件：轄區不限");
});

test("buildAskAnswer names the record type in the empty-result sentence", () => {
  assert.equal(
    buildAskAnswer([], { filters: { kind: "police_press_release" } }).sentences[0].text,
    "查詢條件：轄區不限、類型 警政署新聞稿；查不到符合條件的紀錄。");
});
