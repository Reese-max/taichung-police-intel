import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");
const e2e = await readFile(new URL("../../../scripts/e2e-v6-browser.mjs", import.meta.url), "utf8");

test("homepage intro heading targets police officers", () => {
  assert.ok(frame.includes('<h1 id="govintel-intro-title">警察工作知識，一次查到官方原文</h1>'));
  assert.ok(!frame.includes("全國資料，一次查找"), "old heading removed");
  assert.ok(!frame.includes("一次查找 8 個地方議會"), "old intro copy removed");
});

test("homepage intro copy describes police-relevant lookups", () => {
  for (const text of ["給警察同仁", "議員問過警察局什麼", "警察局怎麼答", "立法院議案", "政府採購", "官方原文連結"]) {
    assert.ok(frame.includes(text), `intro copy includes ${text}`);
  }
});

test("homepage intro links lead with search and a police-filtered link", () => {
  const introStart = frame.indexOf('className="govintel-intro"');
  assert.ok(introStart >= 0, "govintel-intro section found");
  const introEnd = frame.indexOf("<V2DailyDashboard />", introStart);
  assert.ok(introEnd >= 0, "intro section ends before dashboard");
  const introHtml = frame.slice(introStart, introEnd);
  const hrefs = [...introHtml.matchAll(/<Link href="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(hrefs, ["/national/", "/national/?topic=police", "/tracking/", "/about/"]);
});

test("homepage intro has explicit police data link and primary search link", () => {
  assert.ok(frame.includes('<Link href="/national/?topic=police">只看警政相關資料</Link>'));
  assert.ok(frame.includes('<Link href="/national/">開始查詢</Link>'));
});

test("e2e script checks the new police-focused heading", () => {
  assert.ok(e2e.includes('name: "警察工作知識，一次查到官方原文"'));
  assert.ok(!e2e.includes("全國資料，一次查找"), "old heading removed from e2e");
});
