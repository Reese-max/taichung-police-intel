import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");

test("national page maps gateway fallback reason codes to specific user-facing text", () => {
  for (const expected of [
    'MODEL_NO_RESULTS: "AI 解析的條件查無結果"',
    'MODEL_TIMEOUT: "AI 解析逾時"',
    'MODEL_OUTPUT_INVALID: "AI 解析結果格式不正確"',
    'BUDGET_STORE_ERROR: "AI 額度紀錄暫時無法使用"',
    'DAILY_BUDGET_EXCEEDED: "今日 AI 解析額度已用完，每天上午 8 點重新計算"',
    "AI 解析暫時無法使用",
  ]) {
    assert.ok(page.includes(expected), `page.js includes ${expected}`);
  }
});
