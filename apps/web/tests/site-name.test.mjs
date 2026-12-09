import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const frameUrl = new URL("../components/GovIntelFrame.js", import.meta.url);
const layoutUrl = new URL("../app/layout.js", import.meta.url);

test("shared header brand is renamed to 警察工作知識查詢", async () => {
  const source = await readFile(frameUrl, "utf8");
  assert.match(source, /<strong>警察工作知識查詢<\/strong>/);
  assert.match(source, /給警察同仁的官方公開資料查詢/);
  assert.doesNotMatch(source, /議政雷達/);
});

test("browser tab title is renamed to 警察工作知識查詢", async () => {
  const layout = await readFile(layoutUrl, "utf8");
  assert.match(layout, /title:\s*"警察工作知識查詢－/);
  assert.doesNotMatch(layout, /議政雷達/);
});
