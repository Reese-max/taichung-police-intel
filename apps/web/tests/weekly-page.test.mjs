import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/weekly/page.js", import.meta.url), "utf8");
const nav = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");
const about = await readFile(new URL("../app/about/page.js", import.meta.url), "utf8");
test("weekly page, navigation and disclosure", () => {
  for (const text of ["本週警政議題", "載入中", "暫時無法取得本週摘要", "第一份週報尚未產生，請稍後再來", "起的一週", "AI 草稿", "請承辦人覆核後使用", "規則分組（未使用 AI）", "查看官方來源", "只看警政相關"]) assert.ok(page.includes(text), text);
  assert.match(about, /每週[^。]{0,40}(摘要|整理)|(摘要|整理)[^。]{0,40}每週/);
  assert.match(page, /target="_blank" rel="noreferrer"/);
  assert.match(page, /record\.official_url \?/);
  assert.match(nav, /\["\/weekly\/", "本週議題"\]/);
  for (const text of ["每週一", "官方標題", "來源紀錄", "AI 草稿", "規則分組", "官方紀錄本身不會由 AI 生成或改寫", 'href="/weekly/"']) assert.ok(about.includes(text), text);
});
