import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");

const noticeStart = page.indexOf('<details className="national-notice">');
const noticeEnd = page.indexOf("</details>", noticeStart);
const notice = page.slice(noticeStart, noticeEnd);

test("notice block lists NPA law orders and drafts in the summary", () => {
  assert.ok(noticeStart !== -1 && noticeEnd !== -1);
  assert.ok(notice.includes('<summary><span>目前能查：六都議會質詢與答復、立法院議案與質詢、政府採購、警政統計通報、警政署新聞稿、刑事局破案快訊、打詐執行成效、警政署開放資料集、警政署法規命令、警政署法規草案預告、憲法法庭判決、大法官解釋</span><span>了解更多</span></summary>'));
});

test("notice paragraph describes the law kinds scope", () => {
  assert.ok(notice.includes("警政署法規命令與法規草案預告只列內政部警政署全球資訊網公告的標題、日期與官方連結，不含法規條文全文"));
});

test("notice keeps the not-collected and update cadence wording", () => {
  assert.ok(notice.includes("法規條文與警政署函釋尚未收錄"));
  assert.ok(notice.includes("資料每日更新"));
});

test("old not-collected wording is gone", () => {
  assert.ok(!page.includes("法規與警政署函釋尚未收錄"));
});

test("old summary ending is gone", () => {
  assert.ok(!page.includes("警政署開放資料集</span><span>了解更多</span>"));
});
