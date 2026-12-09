import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const sources = [
  ["homepage intro", new URL("../components/GovIntelFrame.js", import.meta.url)],
  ["national page intro", new URL("../app/national/page.js", import.meta.url)],
  ["metadata description", new URL("../app/layout.js", import.meta.url)],
];

for (const [label, url] of sources) {
  test(`${label} does not promise a date on every result`, async () => {
    const source = await readFile(url, "utf8");
    assert.doesNotMatch(source, /都附日期/);
    assert.doesNotMatch(source, /結果附日期/);
    assert.match(source, /官方未提供日期者會註明/);
  });
}

test("homepage intro keeps existing key phrases", async () => {
  const source = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");
  assert.match(source, /給警察同仁的官方公開資料查詢/);
  assert.match(source, /官方原文連結/);
});
