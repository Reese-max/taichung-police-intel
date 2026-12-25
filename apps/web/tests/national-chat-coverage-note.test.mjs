import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const CHAT_COVERAGE_LINE = 'const CHAT_COVERAGE_TEXT = "目前能查：六都議會質詢與答復、立法院議案與質詢、政府採購、警政統計通報、警政署新聞稿、刑事局破案快訊、打詐執行成效、開放資料集、警政署法規命令、警政署法規草案預告、憲法法庭判決、大法官解釋";';
const COVERAGE_JSX = '{turns.length === 0 && <p className="national-chat-coverage">{CHAT_COVERAGE_TEXT}</p>}';

test("national ask page shows a coverage line on the empty chat", async () => {
  const source = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

  assert.ok(source.includes(CHAT_COVERAGE_LINE), "CHAT_COVERAGE_TEXT constant is defined");
  assert.ok(source.includes(COVERAGE_JSX), "coverage <p> is rendered while the conversation is empty");

  const coverageIndex = source.indexOf(COVERAGE_JSX);
  const introIndex = source.indexOf("回答只依本站收錄的官方公開紀錄。");
  const startersIndex = source.indexOf('className="national-chat-starters"');
  assert.ok(introIndex !== -1 && startersIndex !== -1);
  assert.ok(coverageIndex > introIndex, "coverage line sits after the intro paragraph");
  assert.ok(coverageIndex < startersIndex, "coverage line sits before the starter buttons");

  assert.ok(!source.includes('className="national-chat-coverage" role='), "coverage line is not a live region");
});
