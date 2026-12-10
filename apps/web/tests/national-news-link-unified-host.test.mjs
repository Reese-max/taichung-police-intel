import assert from "node:assert/strict";
import test from "node:test";

import {
  buildNewsDashboardUrl,
  isUnifiedHost,
  NEWS_DASHBOARD_URL,
  newsDashboardBase,
  UNIFIED_HOSTNAME,
  UNIFIED_NEWS_PATH,
} from "../lib/national-search.js";

test("unified host constants point at police-knowledge.pages.dev /news", () => {
  assert.equal(UNIFIED_HOSTNAME, "police-knowledge.pages.dev");
  assert.equal(UNIFIED_NEWS_PATH, "/news");
});

test("isUnifiedHost matches the unified host and its preview subdomains only", () => {
  for (const hostname of [
    "police-knowledge.pages.dev",
    "POLICE-KNOWLEDGE.PAGES.DEV",
    "abc123.police-knowledge.pages.dev",
  ]) {
    assert.equal(isUnifiedHost(hostname), true, hostname);
  }
  for (const hostname of [
    "reese-max.github.io",
    "taiwan-intel-dashboard.pages.dev",
    "localhost",
    "",
    undefined,
    null,
    123,
    "evilpolice-knowledge.pages.dev",
    "police-knowledge.pages.dev.example.com",
  ]) {
    assert.equal(isUnifiedHost(hostname), false, String(hostname));
  }
});

test("newsDashboardBase returns the relative /news path on the unified host", () => {
  assert.equal(newsDashboardBase("police-knowledge.pages.dev"), "/news");
  assert.equal(newsDashboardBase("reese-max.github.io"), NEWS_DASHBOARD_URL);
});

test("buildNewsDashboardUrl uses the relative path on the unified host", () => {
  assert.equal(
    buildNewsDashboardUrl("酒駕", "police-knowledge.pages.dev"),
    "/news#scope=domestic&q=%E9%85%92%E9%A7%95",
  );
  assert.equal(
    buildNewsDashboardUrl("警察 & 消防", "police-knowledge.pages.dev"),
    "/news#scope=domestic&q=" + encodeURIComponent("警察 & 消防"),
  );
});

test("buildNewsDashboardUrl keeps the absolute URL on other hosts", () => {
  assert.equal(
    buildNewsDashboardUrl("酒駕", "reese-max.github.io"),
    "https://taiwan-intel-dashboard.pages.dev/#scope=domestic&q=%E9%85%92%E9%A7%95",
  );
});

test("buildNewsDashboardUrl still rejects invalid keywords on the unified host", () => {
  assert.equal(buildNewsDashboardUrl("", "police-knowledge.pages.dev"), "");
  assert.equal(buildNewsDashboardUrl(null, "police-knowledge.pages.dev"), "");
});

test("default hostname comes from globalThis.location", () => {
  try {
    globalThis.location = { hostname: "police-knowledge.pages.dev" };
    assert.ok(buildNewsDashboardUrl("酒駕").startsWith("/news#"));
  } finally {
    delete globalThis.location;
  }
  assert.ok(
    buildNewsDashboardUrl("酒駕").startsWith("https://taiwan-intel-dashboard.pages.dev/#"),
  );
});
