import assert from "node:assert/strict";
import test from "node:test";

import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";
import { questionDateWindow } from "../../../eval/ask-vs-gpt/mechanical.mjs";

const day = "2026-12-07";
const now = new Date("2026-12-07T04:00:00Z");

test("impliedDateRange applies N-year windows", () => {
  assert.deepEqual(impliedDateRange("臺中市議會近一年有哪些詐騙提案？", day), { from: "2025-12-07", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("過去兩年立法院有哪些警察相關議案？", day), { from: "2024-12-07", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("最近3年高雄市議會毒品提案", day), { from: "2023-12-08", to: "2026-12-07" });
});

test("impliedDateRange keeps earlier rules and parses 近十年", () => {
  assert.deepEqual(impliedDateRange("臺中市議會今年詐騙提案", day), { from: "2026-01-01", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("臺中市議會近一個月詐騙提案", day), { from: "2026-11-07", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("臺中市議會近十年詐騙提案", day), { from: "2016-12-09", to: "2026-12-07" });
});

test("questionDateWindow applies N-year windows", () => {
  assert.deepEqual(questionDateWindow("臺中市議會近一年有哪些詐騙提案？", now), { from: "2025-12-07", to: "2026-12-07", phrase: "近一年" });
  assert.deepEqual(questionDateWindow("過去兩年立法院有哪些警察相關議案？", now), { from: "2024-12-07", to: "2026-12-07", phrase: "過去兩年" });
  assert.deepEqual(questionDateWindow("最近3年高雄市議會毒品提案", now), { from: "2023-12-08", to: "2026-12-07", phrase: "近3年" });
});
