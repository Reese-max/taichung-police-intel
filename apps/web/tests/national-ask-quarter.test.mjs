import assert from "node:assert/strict";
import test from "node:test";

import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

const day = "2026-12-16";

test("impliedDateRange reads 第N季 after an explicit year", () => {
  assert.deepEqual(impliedDateRange("2025年第三季臺中市議會詐騙質詢", day), { from: "2025-07-01", to: "2025-09-30" });
  assert.deepEqual(impliedDateRange("民國115年第1季警政議案", day), { from: "2026-01-01", to: "2026-03-31" });
  assert.deepEqual(impliedDateRange("2026 年 Q4 監視器質詢", day), { from: "2026-10-01", to: "2026-12-16" });
  assert.deepEqual(impliedDateRange("2027年第一季", day), {});
});

test("impliedDateRange reads relative-year quarters", () => {
  assert.deepEqual(impliedDateRange("今年第二季酒駕質詢", day), { from: "2026-04-01", to: "2026-06-30" });
  assert.deepEqual(impliedDateRange("去年第四季", day), { from: "2025-10-01", to: "2025-12-31" });
});

test("impliedDateRange reads 上一季 and 本季", () => {
  assert.deepEqual(impliedDateRange("上一季業務質詢", day), { from: "2026-07-01", to: "2026-09-30" });
  assert.deepEqual(impliedDateRange("上季", "2026-02-10"), { from: "2025-10-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("本季", day), { from: "2026-10-01", to: "2026-12-16" });
  assert.deepEqual(impliedDateRange("這一季", day), { from: "2026-10-01", to: "2026-12-16" });
});

test("impliedDateRange keeps earlier rules unchanged", () => {
  assert.deepEqual(impliedDateRange("2025年上半年", day), { from: "2025-01-01", to: "2025-06-30" });
  assert.deepEqual(impliedDateRange("2025 年有哪些詐騙質詢", day), { from: "2025-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("2025年第5季", day), { from: "2025-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("冬季治安質詢", day), {});
});
