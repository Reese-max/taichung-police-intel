import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const read = (path) => readFileSync(resolve(root, path), "utf8");

const readme = read("README.md");
const heading = "## 全國資料層與 `/national/`";
const start = readme.search(/^## 全國資料層與 `\/national\/`/m);
const afterHeading =
  start === -1 ? -1 : readme.indexOf("\n", start) + 1;
const nextHeading =
  afterHeading === -1 ? -1 : readme.indexOf("\n## ", afterHeading);
const section =
  start === -1
    ? ""
    : readme.slice(start, nextHeading === -1 ? undefined : nextHeading);

test("README national section is present", () => {
  assert.ok(start !== -1, `Missing heading: ${heading}`);
});

test("README national section describes the one-sentence ask and its record-bound answer", () => {
  for (const text of [
    "一句話查詢",
    "POST /national/ask",
    "MiniMax-M2.7",
    "規則解析",
    "parser.kind",
    "answer.sentences",
    "record_ids",
    "不由模型生成",
    "answer.as_of",
    "查不到符合條件的紀錄",
    "沒有縣市議會質詢紀錄",
    "eval/ask-vs-gpt/run.mjs",
    "本節不引用勝率",
  ]) {
    assert.ok(
      section.includes(text),
      `Missing README national-ask text: ${text}`,
    );
  }
});

test("README national section does not claim a percentage win-rate", () => {
  assert.ok(
    !/\d+(?:\.\d+)?\s*%/.test(section),
    "Section must not state a percentage win-rate",
  );
});
