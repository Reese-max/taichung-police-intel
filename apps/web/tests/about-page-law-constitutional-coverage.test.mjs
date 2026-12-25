import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../app/about/page.js", import.meta.url), "utf8");

const EXPECTED_LEDE =
  "警察工作知識查詢把警察工作常用的官方公開資料集中在一個地方查詢與追蹤：六都議會質詢與答復、立法院議案、政府採購、內政部警政署警政統計通報、警政署新聞稿、打詐執行成效、開放資料集、警政署法規命令與法規草案預告、憲法法庭判決與大法官解釋、刑事局破案快訊，不必分別打開每個機關網站。每一筆紀錄都連回官方原文，官方未提供日期者會註明。";

test("about lede lists law drafts and constitutional datasets", () => {
  const start = source.indexOf('className="about-lede"');
  assert.ok(start >= 0, "about-lede paragraph exists");
  const lede = source.slice(start, source.indexOf("</p>", start));

  for (const term of [
    "警政署法規命令與法規草案預告",
    "憲法法庭判決與大法官解釋",
    "六都議會質詢與答復",
    "警政署新聞稿",
    "打詐執行成效",
    "開放資料集",
    "警政統計通報",
    "官方未提供日期者會註明",
  ]) {
    assert.ok(lede.includes(term), `lede mentions ${term}`);
  }

  assert.ok(
    lede.indexOf("開放資料集、警政署法規命令") <
      lede.indexOf("憲法法庭判決與大法官解釋"),
    "開放資料集、警政署法規命令 comes before 憲法法庭判決與大法官解釋",
  );
  assert.ok(!lede.includes("議政雷達"), "lede does not mention 議政雷達");
  assert.ok(source.includes(EXPECTED_LEDE), "source contains the exact lede wording");
});
