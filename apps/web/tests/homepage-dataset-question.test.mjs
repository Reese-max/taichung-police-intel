import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildChatPath } from "../lib/national-search.js";

const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");

const DATASET_ENTRY = '{ label: "開放資料集", question: "警政署有哪些開放資料集？" },';
const DATASET_QUESTION = "警政署有哪些開放資料集？";

function commonQuestionsBlock() {
  const start = frame.indexOf("const HOME_COMMON_QUESTIONS = [");
  assert.ok(start >= 0, "HOME_COMMON_QUESTIONS array found");
  const end = frame.indexOf("];", start);
  assert.ok(end > start, "HOME_COMMON_QUESTIONS array closes");
  return frame.slice(start, end);
}

test("homepage common questions include the 開放資料集 entry", () => {
  const block = commonQuestionsBlock();
  assert.ok(block.includes(DATASET_ENTRY), `block includes ${DATASET_ENTRY}`);
});

test("HOME_COMMON_QUESTIONS has exactly 10 entries", () => {
  const block = commonQuestionsBlock();
  const count = block.split('question: "').length - 1;
  assert.equal(count, 10, `expected 10 question entries, got ${count}`);
});

test("開放資料集 comes after 警政署新聞稿", () => {
  const block = commonQuestionsBlock();
  const newsIndex = block.indexOf('label: "警政署新聞稿"');
  const datasetIndex = block.indexOf('label: "開放資料集"');
  assert.ok(newsIndex >= 0, "警政署新聞稿 entry found");
  assert.ok(datasetIndex >= 0, "開放資料集 entry found");
  assert.ok(datasetIndex > newsIndex, "開放資料集 appears after 警政署新聞稿");
});

test("開放資料集 question deep-links to /national/ask/?q=", () => {
  assert.equal(
    buildChatPath(DATASET_QUESTION),
    "/national/ask/?q=" + encodeURIComponent(DATASET_QUESTION)
  );
});
