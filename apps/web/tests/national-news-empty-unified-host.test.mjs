import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { NEWS_DASHBOARD_URL, newsDashboardHome } from "../lib/national-search.js";

test("newsDashboardHome returns /news on the unified host", () => {
  assert.equal(newsDashboardHome("police-knowledge.pages.dev"), "/news");
  assert.equal(newsDashboardHome("abc123.police-knowledge.pages.dev"), "/news");
});

test("newsDashboardHome keeps the absolute dashboard URL elsewhere", () => {
  assert.equal(newsDashboardHome("reese-max.github.io"), NEWS_DASHBOARD_URL);
  assert.equal(newsDashboardHome("evilpolice-knowledge.pages.dev"), NEWS_DASHBOARD_URL);
  assert.equal(newsDashboardHome(undefined), NEWS_DASHBOARD_URL);
});

test("newsDashboardHome defaults to globalThis.location.hostname", () => {
  const previous = globalThis.location;
  try {
    globalThis.location = { hostname: "police-knowledge.pages.dev" };
    assert.equal(newsDashboardHome(), "/news");
  } finally {
    globalThis.location = previous;
  }
});

test("national page empty state links through newsDashboardHome", async () => {
  const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
  assert.ok(page.includes("href={newsDashboardHome()}"));
  assert.ok(!page.includes("href={NEWS_DASHBOARD_URL}"));
});
