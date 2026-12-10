import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../app/about/page.js", import.meta.url), "utf8");

test("about page metadata and h1 use 警察工作知識查詢", () => {
  assert.match(source, /title:\s*"關於｜警察工作知識查詢"/);
  assert.ok(source.includes("三分鐘了解警察工作知識查詢能查什麼"));
  assert.ok(source.includes('<h1 id="about-title">關於警察工作知識查詢</h1>'));
  assert.ok(!source.includes("關於議政雷達"));
  assert.ok(!source.includes("關於｜議政雷達"));
});

test("about lede describes what police can look up", () => {
  const start = source.indexOf('className="about-lede"');
  assert.ok(start >= 0, "about-lede paragraph is present");
  const end = source.indexOf("</p>", start);
  assert.ok(end >= 0, "about-lede paragraph closes");
  const lede = source.slice(start, end);
  assert.ok(lede.includes("警政統計通報"));
  assert.ok(lede.includes("官方未提供日期者會註明"));
  assert.ok(lede.includes("六都議會質詢與答復"));
  assert.ok(!lede.includes("議政雷達"));
});
