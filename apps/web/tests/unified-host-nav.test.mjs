import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  isUnifiedHost,
  resolveNewsHref,
} from "../lib/unified-host.js";

const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");

const OLD_URL = "https://taiwan-intel-dashboard.pages.dev/";

test("resolveNewsHref returns /news on the unified host", () => {
  assert.equal(resolveNewsHref(OLD_URL, "police-knowledge.pages.dev"), "/news");
  assert.equal(resolveNewsHref(OLD_URL, "POLICE-KNOWLEDGE.PAGES.DEV"), "/news");
  assert.equal(resolveNewsHref(OLD_URL, "abc123.police-knowledge.pages.dev"), "/news");
});

test("resolveNewsHref keeps the old URL off the unified host", () => {
  for (const hostname of [
    "reese-max.github.io",
    "localhost",
    "taiwan-intel-dashboard.pages.dev",
    "evilpolice-knowledge.pages.dev",
    "police-knowledge.pages.dev.example.com",
    "",
    undefined,
    null,
  ]) {
    assert.equal(resolveNewsHref(OLD_URL, hostname), OLD_URL, `hostname: ${hostname}`);
  }
});

test("resolveNewsHref leaves other hrefs unchanged on the unified host", () => {
  assert.equal(resolveNewsHref("/national/", "police-knowledge.pages.dev"), "/national/");
});

test("isUnifiedHost matches only the unified hostname and its subdomains", () => {
  assert.equal(isUnifiedHost("police-knowledge.pages.dev"), true);
  assert.equal(isUnifiedHost(42), false);
});

test("GovIntelFrame resolves the news href from the browser hostname", () => {
  assert.ok(frame.includes('from "../lib/unified-host.js"'), "imports unified-host.js");
  assert.ok(
    frame.includes("resolveNewsHref(NEWS_DASHBOARD_URL, window.location.hostname)"),
    "resolves against window.location.hostname",
  );
  assert.ok(frame.includes("useState(NEWS_DASHBOARD_URL)"), "news href state seeded with the old URL");
});
