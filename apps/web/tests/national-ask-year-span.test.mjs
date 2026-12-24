import assert from "node:assert/strict";
import test from "node:test";
import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

const day = "2026-12-07";

test("explicit year spans cover both years", () => {
  assert.deepEqual(impliedDateRange("臺中市議會 2024 年至 2025 年的詐騙質詢", day), { from: "2024-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("113年到114年警政議案", day), { from: "2024-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("2024-2025年酒駕質詢", day), { from: "2024-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("2025～2026 年監視器質詢", day), { from: "2025-01-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("2025年至2024年詐騙", day), { from: "2024-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("2027 年至 2028 年", day), {});
});

test("relative-year since runs up to today", () => {
  assert.deepEqual(impliedDateRange("去年以來的詐騙質詢", day), { from: "2025-01-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("前年至今的酒駕質詢", day), { from: "2024-01-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("去年到今年的監視器質詢", day), { from: "2025-01-01", to: "2026-12-07" });
});

test("existing year rules are unchanged", () => {
  assert.deepEqual(impliedDateRange("去年的詐騙質詢", day), { from: "2025-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("臺中市議會 2024 年以來的監視器質詢", day), { from: "2024-01-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("高雄市議會 2025 年 2 月的酒駕質詢", day), { from: "2025-02-01", to: "2025-02-28" });
  assert.deepEqual(impliedDateRange("新北市議會 2025 年有哪些詐騙質詢？", day), { from: "2025-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("2025年第三季臺中市議會詐騙質詢", day), { from: "2025-07-01", to: "2025-09-30" });
});
