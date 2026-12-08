import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

const day = "2026-12-07";

test("impliedDateRange reads a council term as a since window", () => {
  assert.deepEqual(impliedDateRange("臺中市議會第 4 屆以來，哪些議員最常問詐騙？", day, "臺中市"), { from: "2022-12-25", to: "2026-12-07" });
});

test("impliedDateRange reads a past council term as a closed range", () => {
  assert.deepEqual(impliedDateRange("臺中市議會第三屆警力質詢", day, "臺中市"), { from: "2018-12-25", to: "2022-12-24" });
  assert.deepEqual(impliedDateRange("新北市議會第2屆", day, "新北市"), { from: "2014-12-25", to: "2018-12-24" });
  assert.deepEqual(impliedDateRange("臺南市議會第一屆", day, "臺南市"), { from: "2010-12-25", to: "2014-12-24" });
  assert.deepEqual(impliedDateRange("桃園市議會第1屆", day, "桃園市"), { from: "2014-12-25", to: "2018-12-24" });
  assert.deepEqual(impliedDateRange("臺北市議會第13屆", day, "臺北市"), { from: "2018-12-25", to: "2022-12-24" });
});

test("impliedDateRange caps a current council term at today", () => {
  assert.deepEqual(impliedDateRange("桃園市議會第3屆", day, "桃園市"), { from: "2022-12-25", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("臺北市議會第十四屆", day, "臺北市"), { from: "2022-12-25", to: "2026-12-07" });
});

test("impliedDateRange skips terms outside the known range", () => {
  assert.deepEqual(impliedDateRange("臺北市議會第10屆", day, "臺北市"), {});
  assert.deepEqual(impliedDateRange("高雄市議會第 5 屆", day, "高雄市"), {});
  assert.deepEqual(impliedDateRange("臺中市議會第 0 屆", day, "臺中市"), {});
});

test("impliedDateRange skips the term rule without a six-municipality jurisdiction", () => {
  assert.deepEqual(impliedDateRange("第 4 屆以來詐騙", day), {});
  assert.deepEqual(impliedDateRange("基隆市議會第 4 屆", day, "基隆市"), {});
});

test("impliedDateRange lets the whole-year rule win over the term rule", () => {
  assert.deepEqual(impliedDateRange("臺中市議會 2025 年第 4 屆", day, "臺中市"), { from: "2025-01-01", to: "2025-12-31" });
});

test("impliedDateRange runs the term rule before relative-year rules", () => {
  assert.deepEqual(impliedDateRange("臺中市議會第 4 屆今年詐騙", day, "臺中市"), { from: "2022-12-25", to: "2026-12-07" });
});

test("handleNationalAsk passes the parsed jurisdiction into impliedDateRange", async () => {
  const source = await readFile(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.match(source, /impliedDateRange\(question, day, filters\.jurisdiction\)/);
});
