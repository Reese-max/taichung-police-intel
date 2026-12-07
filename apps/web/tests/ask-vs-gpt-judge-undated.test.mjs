import assert from "node:assert/strict";
import test from "node:test";

const { buildJudgePrompt } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));

const UNDATED_LINE = "機械檢查說明：undated 是本站列出但官方來源未提供日期的紀錄筆數，無法確認是否在日期範圍內，不代表在範圍外。";
const OUT_OF_WINDOW_LINE = "機械檢查說明：out_of_window 是本站列出、有日期但不在問題日期範圍內的紀錄筆數。";

function promptWith(mechanical) {
  return buildJudgePrompt({
    question: "臺中市議會最近對詐騙有什麼提案？",
    site: { records: [{ id: 1, jurisdiction: "臺中市", title: "防詐", official_url: "https://example.gov.tw/1" }], answer: null },
    gptAnswer: "答案",
    today: "2026-12-07",
    mechanical,
  });
}

test("undated explanation appears after 機械檢查 and before GPT answer; no out_of_window line", () => {
  const prompt = promptWith({ date_check: "fail", fabricated: false, out_of_window: 0, undated: 3 });
  assert.ok(prompt.includes(UNDATED_LINE));
  assert.ok(!prompt.includes(OUT_OF_WINDOW_LINE));
  assert.ok(prompt.indexOf("機械檢查：") < prompt.indexOf(UNDATED_LINE));
  assert.ok(prompt.indexOf(UNDATED_LINE) < prompt.indexOf("【GPT 回答】"));
});

test("both explanations appear, undated first", () => {
  const prompt = promptWith({ date_check: "fail", fabricated: false, out_of_window: 2, undated: 1 });
  assert.ok(prompt.includes(UNDATED_LINE));
  assert.ok(prompt.includes(OUT_OF_WINDOW_LINE));
  assert.ok(prompt.indexOf(UNDATED_LINE) < prompt.indexOf(OUT_OF_WINDOW_LINE));
});

test("no explanation lines when counts are zero", () => {
  const prompt = promptWith({ date_check: "pass", fabricated: false, out_of_window: 0, undated: 0 });
  assert.ok(!prompt.includes("機械檢查說明"));
});

test("no explanation lines when mechanical is undefined", () => {
  const prompt = promptWith(undefined);
  assert.ok(!prompt.includes("機械檢查說明"));
});
