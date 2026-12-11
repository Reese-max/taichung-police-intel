import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chatRelatedNews } from "../lib/national-chat-news.js";

const now = new Date("2026-12-11T00:00:00Z");
const feed = {
  schema_version: 1, operating_state: "ACTIVE", stale: false,
  generated_at: "2026-12-10T12:00:00Z",
  items: [
    { authority: "media", title: "臺中破獲詐騙集團", source_url: "https://news.example/a", publisher_name: "中央社", event_time: "2026-12-10T02:00:00Z" },
    { authority: "media", title: "酒駕取締成果", source_url: "https://news.example/b", publisher_name: "公視", event_time: "2026-12-10T03:00:00Z" },
  ],
};
const data = { filters: { q: " 詐騙 " } };
const query = "#scope=domestic&q=%E8%A9%90%E9%A8%99";

test("selects related media news and uses the appropriate dashboard host", () => {
  assert.deepEqual(chatRelatedNews(data, feed, { hostname: "reese-max.github.io", now }), {
    dashboardUrl: `https://taiwan-intel-dashboard.pages.dev/${query}`,
    items: [{ title: "臺中破獲詐騙集團", publisher: "中央社", date: "2026-12-10", url: "https://news.example/a" }],
  });
  assert.equal(chatRelatedNews(data, feed, { hostname: "police-knowledge.pages.dev", now }).dashboardUrl, `/news${query}`);
  assert.deepEqual(chatRelatedNews(data, null, { hostname: "reese-max.github.io", now }), {
    dashboardUrl: `https://taiwan-intel-dashboard.pages.dev/${query}`, items: [],
  });
  const many = { ...feed, items: Array.from({ length: 7 }, (_, i) => ({ ...feed.items[0], source_url: `https://news.example/${i}` })) };
  assert.equal(chatRelatedNews(data, many, { now }).items.length, 5);
});

test("empty or malformed inputs never produce news or throw", () => {
  for (const value of [{ filters: {} }, { filters: { q: "" } }, { filters: { q: "   " } }, { filters: { q: 123 } }, null, undefined]) {
    assert.deepEqual(chatRelatedNews(value, feed), { dashboardUrl: "", items: [] });
  }
  assert.doesNotThrow(() => chatRelatedNews(data, feed, null));
  assert.deepEqual(chatRelatedNews({ get filters() { throw new Error("bad input"); } }, feed), { dashboardUrl: "", items: [] });
});

test("chat page renders labelled news without HTML injection", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  for (const text of ["chatRelatedNews(", "fetchPoliceNewsFeed()", "<ChatRelatedNews data={turn.data} />", "相關新聞（媒體報導，不是官方資料）"]) assert.ok(page.includes(text));
  assert.ok(!page.includes("dangerouslySetInnerHTML"));
});
