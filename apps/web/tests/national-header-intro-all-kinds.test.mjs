import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pageUrl = new URL("../app/national/page.js", import.meta.url);

const INTRO = "<p>用一句話查議會質詢與答復、立法院議案、政府採購、警政統計通報、警政署新聞稿、刑事局破案快訊、打詐執行成效、開放資料集、警政署法規命令、法規草案預告、憲法法庭判決與大法官解釋等官方公開資料；每筆結果都附官方原文連結，官方未提供日期者會註明。</p>";

const KINDS = [
  "議會質詢與答復",
  "立法院議案",
  "政府採購",
  "警政統計通報",
  "警政署新聞稿",
  "刑事局破案快訊",
  "打詐執行成效",
  "開放資料集",
  "警政署法規命令",
  "法規草案預告",
  "憲法法庭判決",
  "大法官解釋",
];

test("/national/ header intro lists every collected record type", async () => {
  const page = await readFile(pageUrl, "utf8");
  const headerStart = page.indexOf('<header className="national-header">');
  const headerEnd = page.indexOf("</header>", headerStart);
  assert.notStrictEqual(headerStart, -1, "national-header should exist");
  assert.notStrictEqual(headerEnd, -1, "national-header should close");
  const header = page.slice(headerStart, headerEnd);

  assert.ok(header.includes(INTRO), "header should include the full intro paragraph");
  for (const kind of KINDS) {
    assert.ok(header.includes(kind), `header should mention ${kind}`);
  }
  assert.ok(!page.includes("打詐執行成效與開放資料集等官方公開資料"), "old intro fragment should be gone");
  assert.ok(header.includes("官方未提供日期者會註明"));
  assert.ok(!/都附日期/.test(header), "header must not promise every record has a date");
});
