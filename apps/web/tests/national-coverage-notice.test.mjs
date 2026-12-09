import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");

test("national notice keeps the details structure", () => {
  assert.ok(page.includes('<details className="national-notice">'));
});

test("summary says what officers can look up", () => {
  assert.ok(page.includes('<summary><span>目前能查：六都議會質詢與答復、立法院議案與質詢、政府採購</span><span>了解更多</span></summary>'));
});

test("paragraph explains coverage and what is not collected", () => {
  assert.ok(page.includes('<p>每筆結果都附官方原文連結，官方未提供日期者會註明，請以官方原文為準；本站只顯示摘要與每段不超過 120 字的引文。高雄市議會只列目錄與官方連結。法規、警政署函釋與警政統計尚未收錄。資料每日更新。</p>'));
});

test("developer-facing wording is gone", () => {
  assert.ok(!page.includes("治理回答證據"));
  assert.ok(!page.includes("TDX 金鑰尚未設定"));
});
