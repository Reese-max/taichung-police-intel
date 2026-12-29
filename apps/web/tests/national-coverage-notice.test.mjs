import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");

test("national notice keeps the details structure", () => {
  assert.ok(page.includes('<details className="national-notice">'));
});

test("summary says what officers can look up", () => {
  assert.ok(page.includes('<summary><span>目前能查：六都議會質詢與答復、立法院議案與質詢、政府採購、警政統計通報、警政署新聞稿、刑事局破案快訊、打詐執行成效、警政署開放資料集、警政署法規命令、警政署法規草案預告、憲法法庭判決、大法官解釋</span><span>了解更多</span></summary>'));
});

test("paragraph explains coverage and what is not collected", () => {
  assert.ok(page.includes('<p>每筆結果都附官方原文連結，官方未提供日期者會註明，請以官方原文為準；本站只顯示摘要與每段不超過 120 字的引文。高雄市議會只列目錄與官方連結。警政統計只收錄內政部警政署警政統計通報的標題、日期與摘要，數字請開啟官方原文查證；警政署新聞稿只列標題、日期與官方連結；打詐執行成效為警政署打詐儀錶板的每月數字，官方未提供發布日期；開放資料集只列內政部警政署在政府資料開放平臺的資料集名稱與連結；警政署法規命令與法規草案預告只列內政部警政署全球資訊網公告的標題、日期與官方連結，不含法規條文全文。法規條文與警政署函釋尚未收錄。資料每日更新。</p>'));
});

test("developer-facing wording is gone", () => {
  assert.ok(!page.includes("治理回答證據"));
  assert.ok(!page.includes("TDX 金鑰尚未設定"));
});
