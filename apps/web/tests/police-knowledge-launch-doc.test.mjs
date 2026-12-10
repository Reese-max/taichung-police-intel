import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const doc = await readFile(new URL("../../../docs/unify/police-knowledge-launch.md", import.meta.url), "utf8");

test("first line is the approval checklist title", () => {
  assert.equal(doc.split("\n")[0], "# police-knowledge 代理上線核准清單");
});

test("doc mentions the key paths, phrases and commands", () => {
  for (const needle of [
    "workers/police-knowledge/_worker.js",
    "需 XISX 核准",
    "ALLOWED_ORIGINS",
    "workers/query-gateway/wrangler.jsonc",
    "node --test apps/web/tests/police-knowledge-proxy.test.mjs",
    "npx wrangler pages deploy workers/police-knowledge --project-name police-knowledge",
  ]) {
    assert.ok(doc.includes(needle), `missing: ${needle}`);
  }
});

test("sections appear in order", () => {
  const headings = [
    "## 路由規則",
    "## 上線前檢查",
    "## 部署步驟（僅限 XISX 執行）",
    "## 上線驗收",
    "## 回退",
  ];
  let last = -1;
  for (const heading of headings) {
    const index = doc.indexOf(heading);
    assert.ok(index > last, `heading missing or out of order: ${heading}`);
    last = index;
  }
});

test("acceptance section lists the launch check URLs", () => {
  const slice = doc.slice(doc.indexOf("## 上線驗收"), doc.indexOf("## 回退"));
  assert.ok(slice.includes("https://police-knowledge.pages.dev/taichung-police-intel/national/"));
  assert.ok(slice.includes("https://police-knowledge.pages.dev/news"));
});

test("rollback section covers deletion and the old URLs", () => {
  const slice = doc.slice(doc.indexOf("## 回退"));
  assert.ok(slice.includes("刪除"));
  assert.ok(slice.includes("https://reese-max.github.io/taichung-police-intel/"));
  assert.ok(slice.includes("https://taiwan-intel-dashboard.pages.dev/"));
});

test("doc carries no secrets or email addresses", () => {
  assert.doesNotMatch(doc, /@[A-Za-z0-9-]+\.[A-Za-z]/);
  assert.doesNotMatch(doc, /CLOUDFLARE_API_TOKEN\s*=|account_id\s*[:=]/i);
});
