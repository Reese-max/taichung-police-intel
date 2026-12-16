import assert from "node:assert/strict";
import test from "node:test";
import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

const day = "2026-12-07";

test("explicit year-month since forms read as open-ended ranges", () => {
  assert.deepEqual(impliedDateRange("2025年3月以來的詐騙質詢", day), { from: "2025-03-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("114年3月起臺中市議會酒駕質詢", day), { from: "2025-03-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("2025 年 10 月至今的監視器質詢", day), { from: "2025-10-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("2026年5月迄今", day), { from: "2026-05-01", to: "2026-12-07" });
});

test("explicit year-month since form in the future returns no range", () => {
  assert.deepEqual(impliedDateRange("2027年1月以來", day), {});
});

test("existing explicit and relative month results stay the same", () => {
  assert.deepEqual(impliedDateRange("2025年3月的詐騙質詢", day), { from: "2025-03-01", to: "2025-03-31" });
  assert.deepEqual(impliedDateRange("2025年3月至5月的詐騙質詢", day), { from: "2025-03-01", to: "2025-05-31" });
  assert.deepEqual(impliedDateRange("去年3月以來的詐騙質詢", day), { from: "2025-03-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("2025年以來", day), { from: "2025-01-01", to: "2026-12-07" });
});
