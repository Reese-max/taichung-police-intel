import assert from "node:assert/strict";
import test from "node:test";
import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

test("implied date ranges cover day words and recent-N-day ranges", () => {
  const day = "2026-12-09";
  assert.deepEqual(impliedDateRange("昨天的業務質詢", day), { from: "2026-12-08", to: "2026-12-08" });
  assert.deepEqual(impliedDateRange("昨日", day), { from: "2026-12-08", to: "2026-12-08" });
  assert.deepEqual(impliedDateRange("前天", day), { from: "2026-12-07", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("今天", day), { from: "2026-12-09", to: "2026-12-09" });
  assert.deepEqual(impliedDateRange("今日", day), { from: "2026-12-09", to: "2026-12-09" });
  assert.deepEqual(impliedDateRange("最近30天", day), { from: "2026-11-09", to: "2026-12-09" });
  assert.deepEqual(impliedDateRange("過去7天", day), { from: "2026-12-02", to: "2026-12-09" });
  assert.deepEqual(impliedDateRange("近十天", day), { from: "2026-11-29", to: "2026-12-09" });
  assert.deepEqual(impliedDateRange("最近兩天", day), { from: "2026-12-07", to: "2026-12-09" });
  assert.deepEqual(impliedDateRange("最近0天", day), { from: "2025-12-09", to: "2026-12-09" });
  assert.deepEqual(impliedDateRange("最近400天", day), { from: "2025-12-09", to: "2026-12-09" });
  assert.deepEqual(impliedDateRange("前年", day), { from: "2024-01-01", to: "2024-12-31" });
  assert.deepEqual(impliedDateRange("上個月", day), { from: "2026-11-01", to: "2026-11-30" });
});
