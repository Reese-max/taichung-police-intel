import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/trial/page.js", import.meta.url), "utf8");
const css = await readFile(new URL("../app/trial/trial.css", import.meta.url), "utf8");
const nav = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");
const about = await readFile(new URL("../app/about/page.js", import.meta.url), "utf8");

test("trial page keeps local timer workflow and privacy disclosure", () => {
  for (const text of [
    "效益計時試用",
    "查詢工作",
    "人工逐站查",
    "用議政雷達",
    "開始計時",
    "停止計時",
    "備註（可留空，最多 200 字）",
    "儲存這筆計時",
    "已存計時",
    "節省 ${row.savedPercent}%",
    "匯出 CSV",
    "清除全部",
    "確認清除全部",
    "計時資料只保存在這個瀏覽器，不會上傳",
  ]) assert.ok(page.includes(text), text);
  assert.match(page, /aria-live="polite" aria-atomic="true"/);
  assert.match(page, /Date\.now\(\) - running\.startedAt/);
  assert.match(page, /window\.localStorage\.setItem\(TRIAL_STORAGE_KEY/);
  assert.match(page, /window\.localStorage\.getItem\(TRIAL_STORAGE_KEY/);
  assert.match(page, /new Blob\(\[trialsToCsv\(entries\)\]/);
  assert.match(page, /govintel-trial-\$\{csvDate\(new Date\(\)\)\}\.csv/);
  assert.match(page, /maxLength=\{200\}/);
  assert.doesNotMatch(page, /fetch\s*\(/);
  assert.doesNotMatch(page, /window\.(confirm|alert|prompt)/);
});

test("trial page styles stay mobile first, touch sized, and use existing tokens", () => {
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /var\(--accent\)/);
  assert.match(css, /var\(--surface-solid\)/);
  assert.match(css, /@media \(min-width: 700px\)/);
  assert.match(css, /@media \(max-width: 420px\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /grid-template-columns:\s*1fr/);
  assert.doesNotMatch(css, /linear-gradient/);
});

test("trial is linked only from about evidence, not main navigation", () => {
  assert.match(about, /href="\/trial\/"/);
  assert.match(about, /效益計時試用<\/Link>：同仁比較人工逐站查與用議政雷達的耗時，資料只存在瀏覽器。/);
  assert.doesNotMatch(nav, /\/trial\//);
});
