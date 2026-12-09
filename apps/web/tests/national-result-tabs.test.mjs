import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("national results provide official and news tabs", async () => {
  const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");
  for (const expected of [
    'const [resultTab, setResultTab] = useState("official");',
    '{results && <div className="national-result-tabs" role="tablist" aria-label="結果分類">',
    'id="national-tab-official"', 'id="national-tab-news"',
    'aria-selected={resultTab === "official"}', 'aria-selected={resultTab === "news"}',
    '>官方資料</button>', '>新聞</button>',
    'id="national-panel-official" role="tabpanel" aria-labelledby="national-tab-official" hidden={resultTab !== "official"}',
    'id="national-panel-news" role="tabpanel" aria-labelledby="national-tab-news" hidden={resultTab !== "news"}',
    '新聞來源目前沒有符合的報導，或新聞來源暫時無法使用。',
    '請輸入關鍵字搜尋，才能列出相關新聞。',
  ]) assert.ok(page.includes(expected), expected);
  assert.equal((page.match(/role="tab"/g) || []).length, 2);
  assert.ok((page.match(/setResultTab\("official"\)/g) || []).length >= 3);
  const order = ['national-result-tabs', 'id="national-panel-official"', 'className="national-answer"', 'className="national-results"', 'national-load-more', 'id="national-panel-news"', 'className="national-related-news"', 'national-related-news-list', 'national-news-empty'].map(value => page.indexOf(value));
  assert.ok(order.every((index, i) => index >= 0 && (i === 0 || index > order[i - 1])));
  assert.ok(css.includes(".national-result-tabs"));
  assert.ok(css.includes(".national-news-empty"));
});
