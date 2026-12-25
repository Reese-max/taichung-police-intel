import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");

const noticeStart = page.indexOf('<details className="national-notice">');
const noticeEnd = page.indexOf("</details>", noticeStart);
const notice = page.slice(noticeStart, noticeEnd);

const NEW_P = "<p>憲法法庭判決與大法官解釋只列司法院公布的字號、日期與案由，不含判決或解釋全文；刑事局破案快訊只列內政部警政署刑事警察局網站的標題、發布日期與官方連結，不含內文。</p>";

test("notice block exists", () => {
  assert.ok(noticeStart !== -1 && noticeEnd !== -1);
});

test("notice block describes constitutional judgments, interpretations and CIB case news", () => {
  assert.ok(notice.includes(NEW_P));
});

test("new paragraph appears after the daily-update paragraph", () => {
  const anchor = notice.indexOf("資料每日更新。</p>");
  assert.ok(anchor !== -1);
  assert.ok(notice.indexOf(NEW_P) > anchor);
});

test("notice block shows the coverage summary", () => {
  assert.ok(notice.includes('<summary><span>目前能查：六都議會質詢與答復、立法院議案與質詢、政府採購、警政統計通報、警政署新聞稿、刑事局破案快訊、打詐執行成效、警政署開放資料集、警政署法規命令、警政署法規草案預告、憲法法庭判決、大法官解釋</span><span>了解更多</span></summary>'));
});

test("notice block contains exactly two paragraphs", () => {
  assert.equal((notice.match(/<p>/g) || []).length, 2);
});
