import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../app/research/research-chat.js", import.meta.url), "utf8");

test("research chat header eyebrow uses 警察工作知識查詢", () => {
  assert.ok(source.includes("警察工作知識查詢 · 公開資料研究"));
});

test("research input note names the 警察工作知識查詢 query service", () => {
  assert.ok(source.includes("會傳到警察工作知識查詢的查詢服務。"));
});

test("research chat source no longer mentions 議政雷達", () => {
  assert.doesNotMatch(source, /議政雷達/);
});
