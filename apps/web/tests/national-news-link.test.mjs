import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { buildNewsDashboardUrl, NEWS_DASHBOARD_URL } from "../lib/national-search.js";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");

test("news dashboard base URL points at the taiwan intel dashboard", () => {
  assert.equal(NEWS_DASHBOARD_URL, "https://taiwan-intel-dashboard.pages.dev/");
});

test("buildNewsDashboardUrl encodes the keyword into the domestic scope hash", () => {
  assert.equal(
    buildNewsDashboardUrl("酒駕"),
    "https://taiwan-intel-dashboard.pages.dev/#scope=domestic&q=%E9%85%92%E9%A7%95",
  );
  assert.equal(
    buildNewsDashboardUrl("  酒駕  "),
    "https://taiwan-intel-dashboard.pages.dev/#scope=domestic&q=%E9%85%92%E9%A7%95",
  );
  const withAmpersand = buildNewsDashboardUrl("警察 & 消防");
  assert.equal(withAmpersand, NEWS_DASHBOARD_URL + "#scope=domestic&q=" + encodeURIComponent("警察 & 消防"));
  assert.ok(withAmpersand.includes("%20%26%20"));
});

test("buildNewsDashboardUrl rejects missing or invalid keywords", () => {
  for (const value of ["", "   ", null, undefined, 123, "a".repeat(1001), "a\0b"]) {
    assert.equal(buildNewsDashboardUrl(value), "");
  }
});

test("national page renders a related-news link below the results", () => {
  assert.match(page, /buildNewsDashboardUrl\(results\.filters\.q\)/);
  assert.match(page, /national-related-news/);
  assert.match(page, /相關新聞/);
  assert.match(page, /媒體報導，不是官方資料/);
  assert.match(page, /rel="noreferrer"/);
  assert.ok(page.indexOf("national-related-news") > page.indexOf("national-load-more"));
});
