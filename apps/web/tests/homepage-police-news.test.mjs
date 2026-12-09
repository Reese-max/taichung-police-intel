import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const component = await readFile(new URL("../components/PoliceNewsSection.js", import.meta.url), "utf8");
const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");
const css = await readFile(new URL("../app/govintel.css", import.meta.url), "utf8");

test("PoliceNewsSection lists only title, publisher, date and link", () => {
  for (const text of [
    '"use client"',
    'import { fetchPoliceNewsFeed, selectPoliceNews } from "../lib/police-news-feed.js";',
    "fetchPoliceNewsFeed()",
    'selectPoliceNews(feed, "")',
    "if (items.length === 0) return null;",
    "近期警政新聞",
    "媒體報導，不是官方資料",
    'rel="noreferrer"',
    "日期未提供",
  ]) {
    assert.ok(component.includes(text), `component includes ${text}`);
  }
});

test("PoliceNewsSection hides itself and renders no extra item fields", () => {
  for (const text of ["summary", "excerpt", "description"]) {
    assert.ok(!component.includes(text), `component omits ${text}`);
  }
});

test("GovIntelFrame mounts PoliceNewsSection between the intro and the dashboard", () => {
  assert.ok(
    frame.includes('import PoliceNewsSection from "./PoliceNewsSection.js";'),
    "frame imports PoliceNewsSection"
  );
  const searchIndex = frame.indexOf('className="govintel-home-search"');
  const newsIndex = frame.indexOf("<PoliceNewsSection />");
  const dashboardIndex = frame.indexOf("<V2DailyDashboard />");
  assert.ok(searchIndex >= 0, "govintel-home-search found");
  assert.ok(newsIndex >= 0, "PoliceNewsSection found");
  assert.ok(dashboardIndex >= 0, "V2DailyDashboard found");
  assert.ok(searchIndex < newsIndex, "news section appears after the search form");
  assert.ok(newsIndex < dashboardIndex, "news section appears before the dashboard");
});

test("police news links keep a 44px touch target", () => {
  assert.ok(
    /\.govintel-police-news a \{[^}]*min-height: 44px/.test(css),
    ".govintel-police-news a rule sets min-height: 44px"
  );
});
