import assert from "node:assert/strict";
import test from "node:test";

import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

const day = "2026-12-07";

test("impliedDateRange maps 本屆/今屆/這屆 to the current council term", () => {
  assert.deepEqual(impliedDateRange("臺中市議會本屆警力質詢", day, "臺中市"), { from: "2022-12-25", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("這一屆詐騙", day, "臺中市"), { from: "2022-12-25", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("這屆詐騙", day, "臺中市"), { from: "2022-12-25", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("本屆以來詐騙", day, "臺中市"), { from: "2022-12-25", to: "2026-12-07" });
});

test("impliedDateRange maps 上屆/上一屆 to the previous council term", () => {
  assert.deepEqual(impliedDateRange("臺中市議會上屆詐騙", day, "臺中市"), { from: "2018-12-25", to: "2022-12-24" });
  assert.deepEqual(impliedDateRange("上一屆詐騙", day, "臺中市"), { from: "2018-12-25", to: "2022-12-24" });
});

test("impliedDateRange maps 這兩屆/近兩屆/最近兩屆 to the last two council terms", () => {
  assert.deepEqual(impliedDateRange("這兩屆酒駕答復", day, "臺中市"), { from: "2018-12-25", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("近兩屆酒駕", day, "臺中市"), { from: "2018-12-25", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("最近兩屆酒駕", day, "臺中市"), { from: "2018-12-25", to: "2026-12-07" });
});

test("impliedDateRange rolls the term over on inauguration day", () => {
  const d = "2026-12-26";
  assert.deepEqual(impliedDateRange("本屆", d, "臺北市"), { from: "2026-12-25", to: "2026-12-26" });
  assert.deepEqual(impliedDateRange("上屆", d, "臺北市"), { from: "2022-12-25", to: "2026-12-24" });
});

test("impliedDateRange skips terms that did not exist for the municipality", () => {
  const d = "2016-06-01";
  assert.deepEqual(impliedDateRange("本屆", d, "桃園市"), { from: "2014-12-25", to: "2016-06-01" });
  assert.deepEqual(impliedDateRange("上屆", d, "桃園市"), {});
  assert.deepEqual(impliedDateRange("這兩屆", d, "桃園市"), {});
});

test("impliedDateRange skips the relative-term rule without a six-municipality jurisdiction", () => {
  assert.deepEqual(impliedDateRange("本屆詐騙", day), {});
  assert.deepEqual(impliedDateRange("基隆市議會本屆", day, "基隆市"), {});
});

test("impliedDateRange keeps explicit and numbered-term rules ahead of relative terms", () => {
  assert.deepEqual(impliedDateRange("臺中市議會第 3 屆和本屆", day, "臺中市"), { from: "2018-12-25", to: "2022-12-24" });
  assert.deepEqual(impliedDateRange("臺中市議會 2025 年本屆", day, "臺中市"), { from: "2025-01-01", to: "2025-12-31" });
  assert.deepEqual(impliedDateRange("臺中市議會本屆今年詐騙", day, "臺中市"), { from: "2022-12-25", to: "2026-12-07" });
});

test("impliedDateRange leaves the generic relative rules untouched", () => {
  assert.deepEqual(impliedDateRange("臺中市議會今年詐騙", day, "臺中市"), { from: "2026-01-01", to: "2026-12-07" });
});
