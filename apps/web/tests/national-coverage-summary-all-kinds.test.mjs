import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");

const noticeStart = page.indexOf('<details className="national-notice">');
const noticeEnd = page.indexOf("</details>", noticeStart);
const notice = page.slice(noticeStart, noticeEnd);

const NEW_SUMMARY = '<summary><span>目前能查：六都議會質詢與答復、立法院議案與質詢、政府採購、警政統計通報、警政署新聞稿、刑事局破案快訊、打詐執行成效、警政署開放資料集、警政署法規命令、警政署法規草案預告、憲法法庭判決、大法官解釋</span><span>了解更多</span></summary>';
const OLD_SUMMARY = '<summary><span>目前能查：六都議會質詢與答復、立法院議案與質詢、政府採購、警政統計通報、警政署新聞稿、打詐執行成效、警政署開放資料集、警政署法規命令、警政署法規草案預告</span><span>了解更多</span></summary>';

test("notice block exists", () => {
  assert.ok(noticeStart !== -1 && noticeEnd !== -1);
});

test("notice block includes the full coverage summary", () => {
  assert.ok(notice.includes(NEW_SUMMARY));
});

test("old summary is gone", () => {
  assert.ok(!notice.includes(OLD_SUMMARY));
});

test("summary mentions each new kind exactly once", () => {
  const summaryStart = notice.indexOf("<summary>");
  const summaryEnd = notice.indexOf("</summary>", summaryStart);
  assert.ok(summaryStart !== -1 && summaryEnd !== -1);
  const summary = notice.slice(summaryStart, summaryEnd);
  for (const kind of ["刑事局破案快訊", "憲法法庭判決", "大法官解釋"]) {
    assert.equal(summary.split(kind).length - 1, 1, kind);
  }
});

test("notice block contains exactly two paragraphs", () => {
  assert.equal((notice.match(/<p>/g) || []).length, 2);
});
