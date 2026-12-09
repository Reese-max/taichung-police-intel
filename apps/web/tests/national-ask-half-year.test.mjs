import assert from "node:assert/strict";
import test from "node:test";
import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

const day = "2026-12-07";

test("前年 maps to the year before last", () => {
  assert.deepEqual(impliedDateRange("前年", day), { from: "2024-01-01", to: "2024-12-31" });
  assert.deepEqual(impliedDateRange("臺中市議會前年度酒駕質詢", day), { from: "2024-01-01", to: "2024-12-31" });
});

test("relative half-year phrases map to half-year ranges", () => {
  assert.deepEqual(impliedDateRange("今年上半年", day), { from: "2026-01-01", to: "2026-06-30" });
  assert.deepEqual(impliedDateRange("今年下半年", day), { from: "2026-07-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("去年下半年的詐騙質詢", day), { from: "2025-07-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("前年上半年", day), { from: "2024-01-01", to: "2024-06-30" });
});

test("explicit year followed by half-year maps to that half", () => {
  assert.deepEqual(impliedDateRange("2025 年上半年詐騙質詢", day), { from: "2025-01-01", to: "2025-06-30" });
  assert.deepEqual(impliedDateRange("民國114年下半年", day), { from: "2025-07-01", to: "2025-12-31" });
});

test("a half that has not started yet yields no range", () => {
  assert.deepEqual(impliedDateRange("今年下半年", "2026-03-10"), {});
});

test("existing rules keep their results", () => {
  assert.deepEqual(impliedDateRange("去年", day), { from: "2025-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("今年", day), { from: "2026-01-01", to: day });
  assert.deepEqual(impliedDateRange("新北市議會 2025 年有哪些詐騙質詢？", day), { from: "2025-01-01", to: "2025-12-31" });
});
