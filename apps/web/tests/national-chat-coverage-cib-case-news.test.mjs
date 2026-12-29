import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { KIND_LABELS } from "../lib/national-search.js";

const CHAT_COVERAGE_LINE = 'const CHAT_COVERAGE_TEXT = "目前能查：六都議會質詢與答復、立法院議案與質詢、政府採購、警政統計通報、警政署新聞稿、刑事局破案快訊、打詐執行成效、開放資料集、警政署法規命令、警政署法規草案預告、憲法法庭判決、大法官解釋";';
const OLD_FRAGMENT = "警政署新聞稿、打詐執行成效";
const COVERAGE_JSX = '{turns.length === 0 && <p className="national-chat-coverage">{CHAT_COVERAGE_TEXT}</p>}';

test("national ask page coverage line lists cib_case_news records", async () => {
  const source = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

  assert.ok(source.includes(CHAT_COVERAGE_LINE), "CHAT_COVERAGE_TEXT includes 刑事局破案快訊");

  const start = source.indexOf('const CHAT_COVERAGE_TEXT = "');
  assert.ok(start !== -1);
  const textStart = start + 'const CHAT_COVERAGE_TEXT = "'.length;
  const textEnd = source.indexOf('";', textStart);
  assert.ok(textEnd !== -1);
  const coverageText = source.slice(textStart, textEnd);

  assert.equal(KIND_LABELS.cib_case_news, "刑事局破案快訊");
  assert.ok(coverageText.includes(KIND_LABELS.cib_case_news), "coverage text includes the cib_case_news label");
  assert.equal(coverageText.split(KIND_LABELS.cib_case_news).length - 1, 1, "刑事局破案快訊 appears exactly once");

  assert.ok(coverageText.includes("警政署新聞稿、刑事局破案快訊、打詐執行成效"), "刑事局破案快訊 sits between 警政署新聞稿 and 打詐執行成效");
  assert.ok(coverageText.endsWith("大法官解釋"), "coverage text still ends with 大法官解釋");

  assert.ok(!source.includes(OLD_FRAGMENT), "old fragment without 刑事局破案快訊 is gone");
  assert.ok(source.includes(COVERAGE_JSX), "coverage <p> is rendered while the conversation is empty");
});
