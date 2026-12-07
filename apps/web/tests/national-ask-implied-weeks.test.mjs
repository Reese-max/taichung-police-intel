import assert from "node:assert/strict";
import test from "node:test";
import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

test("implied date ranges cover weeks and calendar months", () => {
  const day = "2026-12-07";
  assert.deepEqual(impliedDateRange("最近兩週", day), { from: "2026-11-23", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("近一週", day), { from: "2026-11-30", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("過去3星期", day), { from: "2026-11-16", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("近兩個禮拜", day), { from: "2026-11-23", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("本月", day), { from: "2026-12-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("這個月", day), { from: "2026-12-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("上個月", day), { from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(impliedDateRange("上個月", "2026-01-15"), { from: "2025-12-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("上個月", "2026-03-10"), { from: "2026-02-01", to: "2026-02-28" });
  assert.deepEqual(impliedDateRange("今年上個月", day), { from: "2026-01-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("最近", day), { from: "2025-12-07", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("近三個月", day), { from: "2026-09-08", to: "2026-12-07" });
});
