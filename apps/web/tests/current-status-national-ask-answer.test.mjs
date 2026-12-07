import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const read = (path) => readFileSync(resolve(root, path), "utf8");

const currentStatus = read("docs/govintel/competition-2026/CURRENT_STATUS.md");
const heading = "## 全國資料層與議政雷達";
const start = currentStatus.search(/^## 全國資料層與議政雷達/m);
const afterHeading =
  start === -1 ? -1 : currentStatus.indexOf("\n", start) + 1;
const nextHeading =
  afterHeading === -1 ? -1 : currentStatus.indexOf("\n## ", afterHeading);
const section =
  start === -1
    ? ""
    : currentStatus.slice(start, nextHeading === -1 ? undefined : nextHeading);

test("CURRENT_STATUS national section is present", () => {
  assert.ok(start !== -1, `Missing heading: ${heading}`);
});

test("CURRENT_STATUS national section describes the record-bound ask answer and eval", () => {
  for (const text of [
    "answer.sentences",
    "record_ids",
    "不由模型生成",
    "查不到符合條件的紀錄",
    "eval/ask-vs-gpt/run.mjs",
    "eval/ask-vs-gpt/questions.jsonl",
    "本文件不引用勝率",
  ]) {
    assert.ok(
      section.includes(text),
      `Missing CURRENT_STATUS ask-answer text: ${text}`,
    );
  }
});

test("CURRENT_STATUS national section does not claim a percentage win-rate", () => {
  assert.ok(
    !/\d+(?:\.\d+)?\s*%/.test(section),
    "Section must not state a percentage win-rate",
  );
});
