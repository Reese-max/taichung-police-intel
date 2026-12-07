import assert from "node:assert/strict";
import test from "node:test";

const { questionDateWindow } = await import(new URL("../../../eval/ask-vs-gpt/mechanical.mjs", import.meta.url));

const now = new Date("2026-12-07T04:00:00Z");

test("questionDateWindow matches the site's calendar date windows", () => {
  assert.deepEqual(questionDateWindow("臺中市議會去年有幾件詐騙提案？", now), { from: "2025-01-01", to: "2025-12-31", phrase: "去年" });
  assert.deepEqual(questionDateWindow("去年度的提案", now), { from: "2025-01-01", to: "2025-12-31", phrase: "去年度" });
  assert.deepEqual(questionDateWindow("本年度的提案", now), { from: "2026-01-01", to: "2026-12-07", phrase: "本年度" });
  assert.deepEqual(questionDateWindow("上個月有哪些質詢", now), { from: "2026-11-01", to: "2026-11-30", phrase: "上個月" });
  assert.deepEqual(questionDateWindow("本月的提案", now), { from: "2026-12-01", to: "2026-12-07", phrase: "本月" });
  assert.deepEqual(questionDateWindow("這個月的提案", now), { from: "2026-12-01", to: "2026-12-07", phrase: "這個月" });
  assert.deepEqual(questionDateWindow("近兩個禮拜的質詢", now), { from: "2026-11-23", to: "2026-12-07", phrase: "近兩個禮拜" });
  assert.deepEqual(questionDateWindow("去年與今年的提案", now), { from: "2026-01-01", to: "2026-12-07", phrase: "今年" });
  assert.deepEqual(questionDateWindow("高雄市議會最近對詐騙有什麼提案？", now), { from: "2025-12-07", to: "2026-12-07", phrase: "最近" });
  assert.deepEqual(questionDateWindow("上個月", new Date("2027-01-15T04:00:00Z")), { from: "2026-12-01", to: "2026-12-31", phrase: "上個月" });
  assert.deepEqual(questionDateWindow("上月", new Date("2028-03-10T04:00:00Z")), { from: "2028-02-01", to: "2028-02-29", phrase: "上月" });
  assert.deepEqual(questionDateWindow("本月", new Date("2026-12-31T17:00:00Z")), { from: "2027-01-01", to: "2027-01-01", phrase: "本月" });
  assert.deepEqual(questionDateWindow("新竹市議會對電動自行車有什麼提案？", now), null);
});
