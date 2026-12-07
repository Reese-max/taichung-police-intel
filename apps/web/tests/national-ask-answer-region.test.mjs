import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, describeFilters, SIX_MUNICIPALITIES_LABEL } from "../../../workers/query-gateway/src/national-answer.js";

test("SIX_MUNICIPALITIES_LABEL names the six municipalities", () => {
  assert.equal(SIX_MUNICIPALITIES_LABEL, "六都（臺北市、新北市、桃園市、臺中市、臺南市、高雄市）");
});

test("describeFilters describes the six-municipality region filter", () => {
  assert.equal(
    describeFilters({ q: "交通違規檢舉", region: "six" }),
    "查詢條件：關鍵字「交通違規檢舉」、轄區 六都（臺北市、新北市、桃園市、臺中市、臺南市、高雄市）");
});

test("describeFilters combines the region filter with dates and scope", () => {
  assert.equal(
    describeFilters({ q: "酒駕", region: "six", from: "2025-12-07", to: "2026-12-07", scope: "council" }),
    "查詢條件：關鍵字「酒駕」、轄區 六都（臺北市、新北市、桃園市、臺中市、臺南市、高雄市）、日期 2025-12-07 至 2026-12-07、僅限議案與質詢類紀錄");
});

test("describeFilters lets an explicit jurisdiction win over the region filter", () => {
  assert.equal(
    describeFilters({ q: "x", jurisdiction: "高雄市", region: "six" }),
    "查詢條件：關鍵字「x」、轄區 高雄市");
});

test("describeFilters ignores other region values", () => {
  assert.equal(describeFilters({ q: "x", region: "north" }), "查詢條件：關鍵字「x」、轄區不限");
  assert.equal(describeFilters({ q: "x", region: "SIX" }), "查詢條件：關鍵字「x」、轄區不限");
});

test("buildAskAnswer states the six-municipality scope on empty results", () => {
  assert.deepEqual(buildAskAnswer([], { filters: { q: "酒駕", region: "six" } }).sentences,
    [{ text: "查詢條件：關鍵字「酒駕」、轄區 六都（臺北市、新北市、桃園市、臺中市、臺南市、高雄市）；查不到符合條件的紀錄。", record_ids: [] }]);
});
