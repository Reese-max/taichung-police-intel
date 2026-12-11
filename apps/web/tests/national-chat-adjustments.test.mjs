import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatQueryAdjustments } from "../lib/national-chat-adjustments.js";

const BASE = "篩選條件可能由 AI（MiniMax-M2.7）解析；每筆紀錄均為官方來源資料，請透過官方連結查證。";
const SPLIT = "原關鍵字「臺中市詐騙」查無結果，已改為同時比對「臺中市 詐騙」的各個詞。";
const DATES = "因許多紀錄缺少日期，已捨棄日期範圍重試。";

test("chatQueryAdjustments returns [] for non-string or empty input", () => {
  assert.deepEqual(chatQueryAdjustments(undefined), []);
  assert.deepEqual(chatQueryAdjustments(null), []);
  assert.deepEqual(chatQueryAdjustments(42), []);
  assert.deepEqual(chatQueryAdjustments(""), []);
});

test("chatQueryAdjustments ignores the base disclaimer alone", () => {
  assert.deepEqual(chatQueryAdjustments(BASE), []);
});

test("chatQueryAdjustments returns the split-keyword sentence after the disclaimer", () => {
  assert.deepEqual(chatQueryAdjustments(`${BASE} ${SPLIT}`), [SPLIT]);
});

test("chatQueryAdjustments keeps the councilor and date sentences in order", () => {
  const councilor = "原條件查不到列名「王五」議員的紀錄，已改依議員姓名並保留關鍵字「詐騙」查詢。";
  assert.deepEqual(chatQueryAdjustments(`${BASE} ${councilor} ${DATES}`), [councilor, DATES]);
});

test("chatQueryAdjustments returns the plain councilor-name variant", () => {
  const councilor = "原條件查不到列名「王五」議員的紀錄，已改依議員姓名查詢。";
  assert.deepEqual(chatQueryAdjustments(`${BASE} ${councilor}`), [councilor]);
});

test("chatQueryAdjustments removes duplicates and caps at four", () => {
  assert.deepEqual(chatQueryAdjustments(`${DATES} ${DATES}`), [DATES]);
  const six = [
    "原關鍵字「甲」查無結果，已改為同時比對「甲 乙」的各個詞。",
    "原關鍵字「丙」查無結果，已改為同時比對「丙 丁」的各個詞。",
    "原條件查不到列名「王五」議員的紀錄，已改依議員姓名查詢。",
    "原條件查不到列名「王五」議員的紀錄，已改依議員姓名並保留關鍵字「詐騙」查詢。",
    "因許多紀錄缺少日期，已捨棄日期範圍重試。",
    "原關鍵字「戊」查無結果，已改為同時比對「戊 己」的各個詞。",
  ];
  const result = chatQueryAdjustments(six.join(" "));
  assert.equal(result.length, 4);
  assert.deepEqual(result, six.slice(0, 4));
});

test("ask page renders the gateway's query adjustments", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  for (const needle of [
    "chatQueryAdjustments(turn.data?.notice)",
    "national-chat-adjustments",
    "查詢調整：",
  ]) {
    assert.ok(page.includes(needle), `ask page is missing ${needle}`);
  }
});
