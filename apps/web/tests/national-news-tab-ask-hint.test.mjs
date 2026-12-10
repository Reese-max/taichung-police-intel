import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("national news tab explains empty keyword after ask questions", async () => {
  const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
  const importLine = page.split("\n").find(line => line.includes('from "../../lib/national-search.js"'));
  assert.ok(importLine, "import from ../../lib/national-search.js present");
  assert.ok(importLine.includes("NEWS_DASHBOARD_URL"), "NEWS_DASHBOARD_URL imported from shared lib");
  const start = page.indexOf('className="national-news-empty"');
  assert.ok(start >= 0, "national-news-empty element present");
  const block = page.slice(start, page.indexOf("</p>", start));
  const order = [
    "新聞來源目前沒有符合的報導，或新聞來源暫時無法使用。",
    "results.parser ?",
    "這個問題沒有可用來找新聞的關鍵字；請在問題中寫出主題（例如酒駕、詐騙）再問一次，或",
    "href={NEWS_DASHBOARD_URL}",
    "開啟新聞儀表板（另開視窗）",
    "請輸入關鍵字搜尋，才能列出相關新聞。",
  ].map(value => block.indexOf(value));
  assert.ok(order.every((index, i) => index >= 0 && (i === 0 || index > order[i - 1])), `expected ordered tokens, got ${JSON.stringify(order)}`);
  assert.ok(block.includes('target="_blank"'));
  assert.ok(block.includes('rel="noreferrer"'));
  assert.ok(!/summary|excerpt|description/i.test(block));
  assert.ok(!page.includes('"https://taiwan-intel-dashboard.pages.dev/"'), "page must use shared NEWS_DASHBOARD_URL constant");
});
