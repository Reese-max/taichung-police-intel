import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { selectPoliceNews } from "../lib/police-news-feed.js";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");

test("national page imports the police news feed helpers", () => {
  assert.match(page, /import \{ fetchPoliceNewsFeed, selectPoliceNews \} from "\.\.\/\.\.\/lib\/police-news-feed\.js";/);
});

test("national page loads the feed once and selects keyword-matched items", () => {
  assert.ok(page.includes("fetchPoliceNewsFeed()"));
  assert.ok(page.includes("selectPoliceNews(newsFeed, results.filters.q)"));
  assert.ok(page.includes("const [newsFeed, setNewsFeed] = useState(null);"));
});

test("news list renders below the related-news dashboard link", () => {
  const listIndex = page.indexOf("national-related-news-list");
  const linkIndex = page.indexOf('className="national-related-news"');
  const loadMoreIndex = page.indexOf("national-load-more");
  assert.ok(listIndex > linkIndex);
  assert.ok(linkIndex > loadMoreIndex);
});

test("news list block shows only title, publisher, date and link", () => {
  const start = page.indexOf("national-related-news-list");
  const block = page.slice(start, page.indexOf("</ul>", start));
  for (const needle of ["item.title", "item.publisher", "item.url", 'rel="noreferrer"', "日期未提供", "媒體報導，不是官方資料"]) {
    assert.ok(block.includes(needle), `news list block should contain ${needle}`);
  }
  assert.doesNotMatch(block, /summary|excerpt|description/i);
});

test("selectPoliceNews returns at most 5 media items matching the keyword", () => {
  const now = new Date("2026-12-10T00:00:00Z");
  const feed = {
    schema_version: 1,
    operating_state: "ACTIVE",
    stale: false,
    generated_at: now.toISOString(),
    items: [
      ...Array.from({ length: 7 }, (_, i) => ({
        authority: "media",
        title: `酒駕取締 ${i + 1}`,
        publisher_name: "某報",
        source_url: `https://example.com/${i + 1}`,
        event_time: now.toISOString(),
      })),
      { authority: "official", title: "酒駕 官方", source_url: "https://example.com/o" },
    ],
  };
  const matched = selectPoliceNews(feed, "酒駕", now);
  assert.equal(matched.length, 5);
  for (const item of matched) {
    assert.deepEqual(Object.keys(item).sort(), ["date", "publisher", "title", "url"]);
  }
  assert.deepEqual(selectPoliceNews(feed, "詐騙", now), []);
});
