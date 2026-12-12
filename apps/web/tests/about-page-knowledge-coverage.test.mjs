import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../app/about/page.js", import.meta.url), "utf8");

test("about lede lists every live official dataset", () => {
  const start = source.indexOf('className="about-lede"');
  assert.ok(start >= 0, "about-lede paragraph exists");
  const lede = source.slice(start, source.indexOf("</p>", start));
  for (const term of [
    "警政署新聞稿",
    "打詐執行成效",
    "開放資料集",
    "警政統計通報",
    "六都議會質詢與答復",
    "官方未提供日期者會註明",
  ]) {
    assert.ok(lede.includes(term), `lede mentions ${term}`);
  }
});

test("about steps link the /national/ask/ chat exactly once", () => {
  const start = source.indexOf('className="about-steps"');
  assert.ok(start >= 0, "about-steps list exists");
  const steps = source.slice(start, source.indexOf("</ol>", start));
  const askLink = 'href="/national/ask/"';
  assert.ok(steps.includes(askLink), "steps link to /national/ask/");
  assert.equal(
    steps.indexOf(askLink),
    steps.lastIndexOf(askLink),
    "/national/ask/ appears exactly once in the steps list",
  );
  assert.ok(steps.includes("問一句"), "steps mention 問一句");
  assert.ok(source.includes('href="/national/"'), "the /national/ link is still present");
});
