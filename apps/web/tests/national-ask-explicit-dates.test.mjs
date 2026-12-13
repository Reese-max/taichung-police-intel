import assert from "node:assert/strict";
import test from "node:test";

import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

const day = "2026-12-07";

test("impliedDateRange reads an explicit Western year and month", () => {
  assert.deepEqual(impliedDateRange("高雄市議會 2025 年 2 月的酒駕質詢", day), { from: "2025-02-01", to: "2025-02-28" });
  assert.deepEqual(impliedDateRange("2024年2月有哪些毒品質詢", day), { from: "2024-02-01", to: "2024-02-29" });
  assert.deepEqual(impliedDateRange("新北市議會 2025 年 12 月詐騙", day), { from: "2025-12-01", to: "2025-12-31" });
});

test("impliedDateRange reads an explicit ROC year and month", () => {
  assert.deepEqual(impliedDateRange("臺南市議會115 年 3 月警察質詢", day), { from: "2026-03-01", to: "2026-03-31" });
});

test("impliedDateRange reads an explicit whole year", () => {
  assert.deepEqual(impliedDateRange("新北市議會 2025 年有哪些詐騙質詢？", day), { from: "2025-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("民國114年度警政議案", day), { from: "2025-01-01", to: "2025-12-31" });
});

test("impliedDateRange reads an explicit year as a since window", () => {
  assert.deepEqual(impliedDateRange("臺中市議會 2024 年以來的監視器質詢", day), { from: "2024-01-01", to: "2026-12-07" });
});

test("impliedDateRange rejects an invalid month", () => {
  assert.deepEqual(impliedDateRange("2025 年 13 月", day), {});
});

test("impliedDateRange keeps earlier rules unchanged", () => {
  assert.deepEqual(impliedDateRange("最近3年高雄市議會毒品提案", day), { from: "2023-12-08", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("臺中市議會近十年詐騙提案", day), { from: "2016-12-09", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("臺中市議會今年詐騙提案", day), { from: "2026-01-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("第 4 屆以來詐騙", day), {});
});
