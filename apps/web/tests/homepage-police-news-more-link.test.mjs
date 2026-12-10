import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { OLD_NEWS_DASHBOARD_URL, resolveNewsHref } from "../lib/unified-host.js";

const component = await readFile(new URL("../components/PoliceNewsSection.js", import.meta.url), "utf8");

test("PoliceNewsSection resolves the more-news href through the unified host rule", () => {
  assert.ok(component.includes('from "../lib/unified-host.js"'), "component imports unified-host");
  assert.ok(component.includes("useState(OLD_NEWS_DASHBOARD_URL)"), "moreHref defaults to the old dashboard URL");
  assert.ok(
    component.includes("resolveNewsHref(OLD_NEWS_DASHBOARD_URL, window.location.hostname)"),
    "moreHref resolves against window.location.hostname"
  );
});

test("PoliceNewsSection renders a 看更多警政新聞 link under the news list", () => {
  assert.ok(component.includes("href={moreHref}"), "link uses the resolved moreHref");
  assert.ok(component.includes("看更多警政新聞"), "link text present");
  const emptyReturn = component.indexOf("if (items.length === 0) return null;");
  assert.ok(emptyReturn >= 0, "empty-state early return kept");
  assert.ok(
    component.indexOf("看更多警政新聞") > component.indexOf("</ul>"),
    "more link renders after the news list"
  );
  assert.ok(
    component.indexOf("看更多警政新聞") > emptyReturn,
    "more link renders after the empty-state early return"
  );
});

test("resolveNewsHref maps the old dashboard URL to /news only on the unified host", () => {
  assert.equal(resolveNewsHref(OLD_NEWS_DASHBOARD_URL, "police-knowledge.pages.dev"), "/news");
  assert.equal(resolveNewsHref(OLD_NEWS_DASHBOARD_URL, "reese-max.github.io"), OLD_NEWS_DASHBOARD_URL);
});
