import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const read = (path) => readFileSync(resolve(root, path), "utf8");

const registry = JSON.parse(read("docs/govintel/national-sources.v1.json"));
const councils = registry.sources.filter(
  (source) =>
    source.national_source_id.startsWith("N-COUNCIL-") &&
    source.status.startsWith("IMPLEMENTED"),
);

const currentStatus = read("docs/govintel/competition-2026/CURRENT_STATUS.md");
const heading = "## 全國資料層與議政雷達";
const headingLine = currentStatus.search(/^## 全國資料層與議政雷達/m);
const start = headingLine;
const afterHeading =
  headingLine === -1 ? -1 : currentStatus.indexOf("\n", headingLine) + 1;
const nextHeading =
  afterHeading === -1 ? -1 : currentStatus.indexOf("\n## ", afterHeading);
const section =
  start === -1
    ? ""
    : currentStatus.slice(start, nextHeading === -1 ? undefined : nextHeading);

test("CURRENT_STATUS national section is present", () => {
  assert.ok(start !== -1, `Missing heading: ${heading}`);
});

test("CURRENT_STATUS national section lists every implemented council", () => {
  assert.ok(
    councils.length >= 8,
    `Expected at least 8 implemented councils, got ${councils.length}`,
  );
  for (const council of councils) {
    assert.ok(
      section.includes(council.provider),
      `Missing implemented council provider: ${council.provider}`,
    );
  }
});

test("CURRENT_STATUS national section states the council count and searchable sources", () => {
  assert.ok(
    section.includes(`${councils.length} 個地方議會`),
    `Missing council count: ${councils.length} 個地方議會`,
  );
  for (const text of ["立法院", "/national/ask", "/weekly/", "MiniMax-M2.7", "標題", "不含全文", "發布資料鏈"]) {
    assert.ok(section.includes(text), `Missing CURRENT_STATUS national coverage text: ${text}`);
  }
});

test("CURRENT_STATUS national section documents the classification POC scope", () => {
  for (const text of ["29/30", "NEXT_STEPS_2026-11-20.md", "尚無跨家族驗證收據"]) {
    assert.ok(section.includes(text), `Missing CURRENT_STATUS national coverage text: ${text}`);
  }
});

test("CURRENT_STATUS national section precedes the fixed claim table", () => {
  const claimHeading = currentStatus.indexOf("## 固定 Claim／Status／Evidence");
  assert.ok(claimHeading !== -1, "Missing heading: ## 固定 Claim／Status／Evidence");
  assert.ok(
    start !== -1 && start < claimHeading,
    "National section must appear before the fixed claim table",
  );
});
