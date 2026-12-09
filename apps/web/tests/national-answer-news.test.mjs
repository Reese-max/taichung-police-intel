import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");

test("answer block renders a related-news section when newsItems exist", () => {
  assert.ok(page.includes('{newsItems.length > 0 && <div className="national-answer-news">'));
});

test("answer-news block sits inside the answer block, before the list head", () => {
  const answerIndex = page.indexOf('className="national-answer"');
  const newsIndex = page.indexOf('className="national-answer-news"');
  const listHeadIndex = page.indexOf('className="national-list-head"');
  assert.ok(answerIndex > -1);
  assert.ok(newsIndex > answerIndex);
  assert.ok(newsIndex < listHeadIndex);
});

test("answer-news block shows only title, publisher, date and link", () => {
  const start = page.indexOf('className="national-answer-news"');
  const block = page.slice(start, page.indexOf("</div>", start));
  for (const needle of [
    "相關新聞（媒體報導，不是官方資料）",
    "newsItems.map(",
    "item.title",
    "item.publisher",
    "item.url",
    'target="_blank"',
    'rel="noreferrer"',
    "日期未提供",
  ]) {
    assert.ok(block.includes(needle), `answer-news block should contain ${needle}`);
  }
  assert.doesNotMatch(block, /summary|excerpt|description/i);
});

test("national.css styles the answer-news block", () => {
  assert.ok(css.includes(".national-answer-news"));
});
