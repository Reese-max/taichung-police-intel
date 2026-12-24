import assert from "node:assert/strict";
import test from "node:test";
import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

const day = "2026-12-07";

test("bare 上半年/下半年 resolve in the second half of the year", () => {
  assert.deepEqual(impliedDateRange("臺中市議會上半年的詐騙質詢", day), { from: "2026-01-01", to: "2026-06-30" });
  assert.deepEqual(impliedDateRange("下半年警政議案", day), { from: "2026-07-01", to: "2026-12-07" });
});

test("bare 上半年/下半年 resolve in the first half of the year", () => {
  assert.deepEqual(impliedDateRange("上半年的監視器質詢", "2026-03-15"), { from: "2026-01-01", to: "2026-03-15" });
  assert.deepEqual(impliedDateRange("下半年的酒駕質詢", "2026-03-15"), { from: "2025-07-01", to: "2025-12-31" });
});

test("existing rules are unchanged", () => {
  assert.deepEqual(impliedDateRange("今年上半年", day), { from: "2026-01-01", to: "2026-06-30" });
  assert.deepEqual(impliedDateRange("去年下半年的質詢", day), { from: "2025-07-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("2025年上半年", day), { from: "2025-01-01", to: "2025-06-30" });
  assert.deepEqual(impliedDateRange("近半年的詐騙質詢", day), { from: "2026-06-07", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("詐騙質詢", day), {});
});
