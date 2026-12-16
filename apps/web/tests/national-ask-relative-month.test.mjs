import assert from "node:assert/strict";
import test from "node:test";
import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

const day = "2026-12-07";

test("relative-year months resolve to that month", () => {
  assert.deepEqual(impliedDateRange("今年3月的詐騙質詢", day), { from: "2026-03-01", to: "2026-03-31" });
  assert.deepEqual(impliedDateRange("去年10月臺中市議會酒駕質詢", day), { from: "2025-10-01", to: "2025-10-31" });
  assert.deepEqual(impliedDateRange("前年 2 月的監視器質詢", day), { from: "2024-02-01", to: "2024-02-29" });
  assert.deepEqual(impliedDateRange("本年度5月警政議案", day), { from: "2026-05-01", to: "2026-05-31" });
});

test("relative-year months clamp to day or bail out", () => {
  assert.deepEqual(impliedDateRange("今年12月的質詢", day), { from: "2026-12-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("今年5月", "2026-03-15"), {});
});

test("relative-year month spans and since forms", () => {
  assert.deepEqual(impliedDateRange("去年3月至5月的詐騙質詢", day), { from: "2025-03-01", to: "2025-05-31" });
  assert.deepEqual(impliedDateRange("去年3月以來的詐騙質詢", day), { from: "2025-03-01", to: "2026-12-07" });
});

test("explicit month spans cover every month in the range", () => {
  assert.deepEqual(impliedDateRange("2025年3月至5月的詐騙質詢", day), { from: "2025-03-01", to: "2025-05-31" });
  assert.deepEqual(impliedDateRange("2025 年 3 月到 5 月", day), { from: "2025-03-01", to: "2025-05-31" });
  assert.deepEqual(impliedDateRange("113年11月到114年2月警政議案", day), { from: "2024-11-01", to: "2025-02-28" });
  assert.deepEqual(impliedDateRange("2025年5月至3月", day), { from: "2025-03-01", to: "2025-05-31" });
  assert.deepEqual(impliedDateRange("2026年11月～2027年1月", day), { from: "2026-11-01", to: "2026-12-07" });
});

test("existing rules are unchanged", () => {
  assert.deepEqual(impliedDateRange("高雄市議會 2025 年 2 月的酒駕質詢", day), { from: "2025-02-01", to: "2025-02-28" });
  assert.deepEqual(impliedDateRange("去年的詐騙質詢", day), { from: "2025-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("今年上半年", day), { from: "2026-01-01", to: "2026-06-30" });
  assert.deepEqual(impliedDateRange("去年第三季", day), { from: "2025-07-01", to: "2025-09-30" });
  assert.deepEqual(impliedDateRange("2024 年至 2025 年", day), { from: "2024-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("最近3個月的詐騙質詢", day), { from: "2026-09-08", to: "2026-12-07" });
});
