import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { CHAT_STARTER_QUESTIONS } from "../lib/national-chat.js";

const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");

function commonQuestionsBlock() {
  const start = frame.indexOf("const HOME_COMMON_QUESTIONS = [");
  assert.ok(start >= 0, "HOME_COMMON_QUESTIONS array found");
  const end = frame.indexOf("];", start);
  assert.ok(end > start, "HOME_COMMON_QUESTIONS array closes");
  return frame.slice(start, end);
}

test("frame source includes the 打詐成效 entry line", () => {
  const block = commonQuestionsBlock();
  assert.ok(
    block.includes('{ label: "打詐成效", question: "警政署打詐儀錶板最近公布了哪些執行成效？" },'),
    "block includes 打詐成效 entry line"
  );
});

test("frame source includes the 警政署新聞稿 entry line", () => {
  const block = commonQuestionsBlock();
  assert.ok(
    block.includes('{ label: "警政署新聞稿", question: "警政署最近發布了哪些新聞稿？" },'),
    "block includes 警政署新聞稿 entry line"
  );
});

test("block includes every CHAT_STARTER_QUESTIONS entry", () => {
  const block = commonQuestionsBlock();
  for (const item of CHAT_STARTER_QUESTIONS) {
    assert.ok(
      block.includes(`{ label: "${item.label}", question: "${item.question}" },`),
      `block includes ${item.label} entry`
    );
  }
});

test("block has exactly 10 question entries", () => {
  const block = commonQuestionsBlock();
  const count = block.split('question: "').length - 1;
  assert.equal(count, 10, `expected 10 question entries, got ${count}`);
});

test("block order: 警政統計 before 打詐成效 before 警政署新聞稿", () => {
  const block = commonQuestionsBlock();
  const statsIndex = block.indexOf('label: "警政統計"');
  const fraudIndex = block.indexOf('label: "打詐成效"');
  const newsIndex = block.indexOf('label: "警政署新聞稿"');
  assert.ok(statsIndex >= 0, "警政統計 entry found");
  assert.ok(fraudIndex >= 0, "打詐成效 entry found");
  assert.ok(newsIndex >= 0, "警政署新聞稿 entry found");
  assert.ok(statsIndex < fraudIndex, "警政統計 appears before 打詐成效");
  assert.ok(fraudIndex < newsIndex, "打詐成效 appears before 警政署新聞稿");
});
