import assert from "node:assert/strict";
import test from "node:test";
import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

test("implied date ranges map 上週 and 本週 to calendar weeks", () => {
  assert.deepEqual(impliedDateRange("上週業務質詢", "2026-12-09"), { from: "2026-11-30", to: "2026-12-06" });
  assert.deepEqual(impliedDateRange("上個星期", "2026-12-09"), { from: "2026-11-30", to: "2026-12-06" });
  assert.deepEqual(impliedDateRange("上禮拜", "2026-12-07"), { from: "2026-11-30", to: "2026-12-06" });
  assert.deepEqual(impliedDateRange("上周", "2026-12-13"), { from: "2026-11-30", to: "2026-12-06" });
  assert.deepEqual(impliedDateRange("本週", "2026-12-09"), { from: "2026-12-07", to: "2026-12-09" });
  assert.deepEqual(impliedDateRange("這個星期", "2026-12-07"), { from: "2026-12-07", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("這周", "2026-12-13"), { from: "2026-12-07", to: "2026-12-13" });
  assert.deepEqual(impliedDateRange("上週", "2027-01-01"), { from: "2026-12-21", to: "2026-12-27" });
  assert.deepEqual(impliedDateRange("這週末", "2026-12-09"), {});
  assert.deepEqual(impliedDateRange("最近一週", "2026-12-09"), { from: "2026-12-02", to: "2026-12-09" });
  assert.deepEqual(impliedDateRange("上個月", "2026-12-09"), { from: "2026-11-01", to: "2026-11-30" });
});
