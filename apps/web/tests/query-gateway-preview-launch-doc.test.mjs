import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const doc = await readFile(new URL("../../../docs/unify/query-gateway-preview-launch.md", import.meta.url), "utf8");

test("first line is the approval checklist title", () => {
  assert.equal(doc.split("\n")[0], "# query gateway preview 上線核准清單");
});

test("doc mentions the key paths, phrases and commands", () => {
  for (const needle of [
    "workers/query-gateway/wrangler.jsonc",
    "govintel-query-gateway-preview",
    "NATIONAL_ASK_LLM_ANSWER",
    "需 XISX 核准",
    "national_ask_budget",
    "npx wrangler secret put MINIMAX_API_KEY --env preview",
    "npx wrangler deploy --env preview",
    "--preview-endpoint",
  ]) {
    assert.ok(doc.includes(needle), `missing: ${needle}`);
  }
});

test("sections appear in order", () => {
  const headings = [
    "## 設定內容",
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

test("acceptance section lists the preview URL and launch signals", () => {
  const slice = doc.slice(doc.indexOf("## 上線驗收"), doc.indexOf("## 回退"));
  assert.ok(slice.includes("https://govintel-query-gateway-preview.irisx-tracker.workers.dev"));
  assert.ok(slice.includes("answer.kind"));
  assert.ok(slice.includes("fabricated"));
});

test("rollback section covers deleting the preview worker", () => {
  const slice = doc.slice(doc.indexOf("## 回退"));
  assert.ok(slice.includes("npx wrangler delete --env preview"));
});

test("doc carries no secrets or email addresses", () => {
  assert.doesNotMatch(doc, /@[A-Za-z0-9-]+\.[A-Za-z]/);
  assert.doesNotMatch(doc, /CLOUDFLARE_API_TOKEN\s*=|account_id\s*[:=]|MINIMAX_API_KEY\s*=/i);
});
