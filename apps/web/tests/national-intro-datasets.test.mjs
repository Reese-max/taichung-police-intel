import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pageUrl = new URL("../app/national/page.js", import.meta.url);
const layoutUrl = new URL("../app/layout.js", import.meta.url);

test("/national/ header intro lists all seven datasets", async () => {
  const page = await readFile(pageUrl, "utf8");
  const intro = "<p>用一句話查議會質詢與答復、立法院議案、政府採購、警政統計通報、警政署新聞稿、刑事局破案快訊、打詐執行成效、開放資料集、警政署法規命令、法規草案預告、憲法法庭判決與大法官解釋等官方公開資料；每筆結果都附官方原文連結，官方未提供日期者會註明。</p>";
  assert.ok(page.includes(intro));
  for (const dataset of ["警政署新聞稿", "打詐執行成效", "開放資料集"]) {
    assert.ok(intro.includes(dataset), `intro should mention ${dataset}`);
  }
  assert.ok(!page.includes("政府採購、警政統計通報等官方公開資料"));
});

test("site description lists all seven datasets", async () => {
  const layout = await readFile(layoutUrl, "utf8");
  assert.ok(layout.includes('description: "給警察同仁的官方公開資料查詢：議會質詢與答復、立法院議案、政府採購、警政統計通報、警政署新聞稿、打詐執行成效與開放資料集，每筆結果附官方原文連結，官方未提供日期者會註明。"'));
});
