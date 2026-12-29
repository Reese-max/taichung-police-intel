import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");

const noticeStart = page.indexOf('<details className="national-notice">');
const noticeEnd = page.indexOf("</details>", noticeStart);
const notice = page.slice(noticeStart, noticeEnd);

test("notice block lists the new covered kinds in the summary", () => {
  assert.ok(noticeStart !== -1 && noticeEnd !== -1);
  assert.ok(notice.includes('<summary><span>目前能查：六都議會質詢與答復、立法院議案與質詢、政府採購、警政統計通報、警政署新聞稿、刑事局破案快訊、打詐執行成效、警政署開放資料集、警政署法規命令、警政署法規草案預告、憲法法庭判決、大法官解釋</span><span>了解更多</span></summary>'));
});

test("notice paragraph describes press releases, fraud stats and open datasets", () => {
  assert.ok(notice.includes("警政署新聞稿只列標題、日期與官方連結"));
  assert.ok(notice.includes("打詐執行成效為警政署打詐儀錶板的每月數字，官方未提供發布日期"));
  assert.ok(notice.includes("開放資料集只列內政部警政署在政府資料開放平臺的資料集名稱與連結"));
});

test("notice keeps the not-collected and update cadence wording", () => {
  assert.ok(notice.includes("法規條文與警政署函釋尚未收錄"));
  assert.ok(notice.includes("資料每日更新"));
});

test("old summary ending at the stats bulletin is gone", () => {
  assert.ok(!page.includes("目前能查：六都議會質詢與答復、立法院議案與質詢、政府採購、警政統計通報</span>"));
});
