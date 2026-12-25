import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");

test("national page lists twelve common police questions", () => {
  const start = page.indexOf("const EXAMPLE_QUESTIONS = [");
  assert.notEqual(start, -1);
  const block = page.slice(start, page.indexOf("];", start) + 2);
  assert.equal((block.match(/question: "/g) || []).length, 12);
  for (const label of ["議員問過什麼", "本局怎麼答", "待追蹤事項", "可能被問什麼", "立法院議案", "政府採購", "警政統計", "打詐成效", "警政署新聞稿", "開放資料集", "警政署法規命令", "憲法法庭判決"]) {
    assert.ok(block.includes(label), `missing label ${label}`);
  }
});

test("ask accepts an explicit question text", () => {
  assert.match(page, /async function ask\(text = question, previous = askHistory\)/);
  assert.match(page, /JSON\.stringify\(buildAskBody\(text, previous\)\)/);
});

test("example buttons call askExample with the full question", () => {
  assert.match(page, /function askExample\(text\)/);
  assert.match(page, /onClick=\{\(\) => askExample\(item\.question\)\}/);
  assert.ok(page.includes('className="national-examples" role="group" aria-label="常用問法"'));
});

test("heading speaks to police users and old example is gone", () => {
  assert.match(page, /<h1 id="national-title">警察工作知識查詢<\/h1>/);
  assert.ok(!page.includes("例如：高雄市議會最近關於監視器的議案"));
});

test("example buttons keep a 44px touch target", () => {
  assert.match(css, /\.national-examples button\s*\{[^}]*min-height:\s*44px/);
});
