import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const pageUrl = new URL("../app/public-query/page.js", import.meta.url);
const chatUrl = new URL("../components/QueryChat.js", import.meta.url);

test("public-query eyebrow uses 警察工作知識查詢", async () => {
  const source = await readFile(pageUrl, "utf8");
  assert.ok(source.includes('<p className="pq-eyebrow">警察工作知識查詢 · 免登入公開查詢</p>'));
  assert.doesNotMatch(source, /議政雷達/);
});

test("QueryChat heading uses 警察工作知識查詢", async () => {
  const source = await readFile(chatUrl, "utf8");
  assert.ok(source.includes('<h2 id="pq-chat-title">警察工作知識查詢 · 對話查詢</h2>'));
  assert.ok(source.includes('aria-labelledby="pq-chat-title"'));
  assert.doesNotMatch(source, /議政雷達/);
});
