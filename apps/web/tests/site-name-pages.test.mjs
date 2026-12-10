import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const trackingUrl = new URL("../app/tracking/page.js", import.meta.url);
const researchUrl = new URL("../app/research/page.js", import.meta.url);

test("tracking page title uses 警察工作知識查詢", async () => {
  const source = await readFile(trackingUrl, "utf8");
  assert.match(source, /title:\s*"我的追蹤｜警察工作知識查詢"/);
  assert.doesNotMatch(source, /議政雷達/);
});

test("research page title uses 警察工作知識查詢", async () => {
  const source = await readFile(researchUrl, "utf8");
  assert.match(source, /title:\s*"公開資料研究｜警察工作知識查詢"/);
  assert.doesNotMatch(source, /議政雷達/);
});
