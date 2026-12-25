import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const CHAT_COVERAGE_LINE = 'const CHAT_COVERAGE_TEXT = "目前能查：六都議會質詢與答復、立法院議案與質詢、政府採購、警政統計通報、警政署新聞稿、刑事局破案快訊、打詐執行成效、開放資料集、警政署法規命令、警政署法規草案預告、憲法法庭判決、大法官解釋";';
const OLD_ENDING = '開放資料集、警政署法規命令";';

test("national ask page coverage line lists police_law_draft records", async () => {
  const source = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

  assert.ok(source.includes(CHAT_COVERAGE_LINE), "CHAT_COVERAGE_TEXT ends with 警政署法規草案預告");
  assert.ok(!source.includes(OLD_ENDING), "coverage text no longer ends at 警政署法規命令");

  const start = source.indexOf('const CHAT_COVERAGE_TEXT = "');
  assert.ok(start !== -1);
  const textStart = start + 'const CHAT_COVERAGE_TEXT = "'.length;
  const textEnd = source.indexOf('";', textStart);
  assert.ok(textEnd !== -1);
  const coverageText = source.slice(textStart, textEnd);

  assert.equal(coverageText.split("警政署法規草案預告").length - 1, 1, "警政署法規草案預告 appears exactly once");
  assert.ok(coverageText.includes("警政署法規草案預告"), "coverage text still includes 警政署法規草案預告");
  assert.ok(coverageText.includes("警政署法規命令"), "coverage text still includes 警政署法規命令");
});
