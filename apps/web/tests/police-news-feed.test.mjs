import assert from "node:assert/strict";
import test from "node:test";

import {
  POLICE_NEWS_MAX_ITEMS,
  POLICE_NEWS_MAX_AGE_HOURS,
  isPoliceNewsFeedUsable,
  selectPoliceNews,
} from "../lib/police-news-feed.js";

const now = new Date("2026-12-10T04:00:00Z");

function feed(items, overrides = {}) {
  return {
    schema_version: 1,
    generated_at: "2026-12-10T03:00:00Z",
    operating_state: "ACTIVE",
    stale: false,
    items,
    ...overrides,
  };
}

function mediaItem(overrides = {}) {
  return {
    discovery_id: "D-001",
    title: "測試新聞標題",
    event_time: "2026-12-09T17:30:00Z",
    observed_at: "2026-12-09T18:00:00Z",
    publisher_name: "某媒體",
    authority: "media",
    source_url: "https://news.example/001",
    summary: "不該出現的摘要",
    ...overrides,
  };
}

// ── Constants ──────────────────────────────────────────────────────────────

test("constants export the expected caps", () => {
  assert.equal(POLICE_NEWS_MAX_ITEMS, 5);
  assert.equal(POLICE_NEWS_MAX_AGE_HOURS, 48);
});

// ── Keyword filtering ──────────────────────────────────────────────────────

test("keyword 酒駕 returns only matching titles in input order without summary", () => {
  const items = [
    mediaItem({ discovery_id: "D-1", title: "男酒駕查獲", source_url: "https://news.example/a" }),
    mediaItem({ discovery_id: "D-2", title: "交通事故統計", source_url: "https://news.example/b" }),
    mediaItem({ discovery_id: "D-3", title: "夜間酒駕取締", source_url: "https://news.example/c" }),
  ];
  const result = selectPoliceNews(feed(items), "酒駕", now);
  assert.deepEqual(result, [
    {
      title: "男酒駕查獲",
      publisher: "某媒體",
      date: "2026-12-10",
      url: "https://news.example/a",
    },
    {
      title: "夜間酒駕取締",
      publisher: "某媒體",
      date: "2026-12-10",
      url: "https://news.example/c",
    },
  ]);
  for (const item of result) {
    assert.deepEqual(Object.keys(item).sort(), ["date", "publisher", "title", "url"]);
    assert.equal(item.summary, undefined);
  }
});

// ── Date conversion ────────────────────────────────────────────────────────

test("date falls back from event_time to observed_at to null", () => {
  const items = [
    mediaItem({ discovery_id: "D-1", event_time: "2026-12-09T17:30:00Z", source_url: "https://news.example/a" }),
    mediaItem({
      discovery_id: "D-2",
      event_time: null,
      observed_at: "2026-12-08T01:00:00Z",
      source_url: "https://news.example/b",
    }),
    mediaItem({ discovery_id: "D-3", event_time: null, observed_at: null, source_url: "https://news.example/c" }),
  ];
  const result = selectPoliceNews(feed(items), "", now);
  assert.equal(result[0].date, "2026-12-10");
  assert.equal(result[1].date, "2026-12-08");
  assert.equal(result[2].date, null);
});

// ── Cap ────────────────────────────────────────────────────────────────────

test("seven matching items return exactly five", () => {
  const items = Array.from({ length: 7 }, (_, i) =>
    mediaItem({
      discovery_id: `D-${i}`,
      title: `酒駕案例 ${i}`,
      source_url: `https://news.example/item${i}`,
    }),
  );
  assert.equal(selectPoliceNews(feed(items), "酒駕", now).length, 5);
});

test('empty keyword "  " returns the first five valid items', () => {
  const items = Array.from({ length: 7 }, (_, i) =>
    mediaItem({
      discovery_id: `D-${i}`,
      title: `新聞 ${i}`,
      source_url: `https://news.example/item${i}`,
    }),
  );
  const result = selectPoliceNews(feed(items), "  ", now);
  assert.equal(result.length, 5);
  assert.equal(result[0].title, "新聞 0");
  assert.equal(result[4].title, "新聞 4");
});

// ── Case-insensitive Latin keyword ─────────────────────────────────────────

test("keyword matching is case-insensitive for Latin text", () => {
  const items = [
    mediaItem({ discovery_id: "D-1", title: "ATM 詐騙防制", source_url: "https://news.example/a" }),
    mediaItem({ discovery_id: "D-2", title: "普通新聞", source_url: "https://news.example/b" }),
  ];
  const result = selectPoliceNews(feed(items), "atm", now);
  assert.equal(result.length, 1);
  assert.equal(result[0].title, "ATM 詐騙防制");
});

// ── Skipped items ──────────────────────────────────────────────────────────

test("invalid items are excluded: official, empty title, bad urls, duplicates", () => {
  const items = [
    mediaItem({ discovery_id: "D-1", authority: "official", source_url: "https://news.example/a" }),
    mediaItem({ discovery_id: "D-2", title: "   ", source_url: "https://news.example/b" }),
    mediaItem({ discovery_id: "D-3", title: "http news", source_url: "http://news.example/c" }),
    mediaItem({ discovery_id: "D-4", title: "js url", source_url: "javascript:alert(1)" }),
    mediaItem({ discovery_id: "D-5", title: "not a url", source_url: "not a url" }),
    mediaItem({ discovery_id: "D-6", title: "first dup", source_url: "https://news.example/dup" }),
    mediaItem({ discovery_id: "D-7", title: "second dup", source_url: "https://news.example/dup" }),
    mediaItem({ discovery_id: "D-8", title: "valid item", source_url: "https://news.example/z" }),
  ];
  const result = selectPoliceNews(feed(items), "", now);
  assert.equal(result.length, 2);
  assert.equal(result[0].title, "first dup");
  assert.equal(result[1].title, "valid item");
});

// ── Publisher fallback ─────────────────────────────────────────────────────

test("missing publisher_name yields 媒體未標示", () => {
  const items = [
    mediaItem({ discovery_id: "D-1", publisher_name: undefined, source_url: "https://news.example/a" }),
    mediaItem({ discovery_id: "D-2", publisher_name: "   ", source_url: "https://news.example/b" }),
    mediaItem({ discovery_id: "D-3", publisher_name: "有媒體", source_url: "https://news.example/c" }),
  ];
  const result = selectPoliceNews(feed(items), "", now);
  assert.equal(result[0].publisher, "媒體未標示");
  assert.equal(result[1].publisher, "媒體未標示");
  assert.equal(result[2].publisher, "有媒體");
  assert.equal(result[0].summary, undefined);
});

// ── Unusable feeds ─────────────────────────────────────────────────────────

test("unusable feeds return [] and isPoliceNewsFeedUsable returns false", () => {
  const base = feed([mediaItem()]);
  const cases = [
    null,
    [],
    { ...base, schema_version: 2 },
    { ...base, operating_state: "DEGRADED", stale: true },
    { ...base, operating_state: "ACTIVE", stale: true },
    { ...base, generated_at: "2026-12-07T03:59:00Z" },
    { ...base, generated_at: "2026-12-10T04:10:00Z" },
    { ...base, generated_at: "bad" },
    { ...base, items: "not an array" },
  ];
  for (const f of cases) {
    assert.equal(isPoliceNewsFeedUsable(f, now), false, String(f));
    assert.deepEqual(selectPoliceNews(f, "", now), [], String(f));
  }

  assert.equal(isPoliceNewsFeedUsable(base, new Date("invalid")), false);
  assert.deepEqual(selectPoliceNews(base, "", new Date("invalid")), []);
});

// ── Empty items ────────────────────────────────────────────────────────────

test("empty items feed is usable and selects nothing", () => {
  const f = feed([]);
  assert.equal(isPoliceNewsFeedUsable(f, now), true);
  assert.deepEqual(selectPoliceNews(f, "x", now), []);
});

// ── Non-string keyword ─────────────────────────────────────────────────────

test("non-string keyword behaves like empty; 1001 chars returns []", () => {
  const items = [
    mediaItem({ discovery_id: "D-1", title: "普通新聞", source_url: "https://news.example/a" }),
    mediaItem({ discovery_id: "D-2", title: "另一則", source_url: "https://news.example/b" }),
  ];
  const f = feed(items);
  assert.deepEqual(selectPoliceNews(f, null, now).length, 2);
  assert.deepEqual(selectPoliceNews(f, 123, now).length, 2);
  assert.deepEqual(selectPoliceNews(f, "x".repeat(1001), now), []);
});

// ── Non-object items skipped without throwing ──────────────────────────────

test("items containing null and a number are skipped without throwing", () => {
  const items = [null, 42, mediaItem({ discovery_id: "D-1", title: "存活", source_url: "https://news.example/x" })];
  assert.doesNotThrow(() => selectPoliceNews(feed(items), "", now));
  const result = selectPoliceNews(feed(items), "", now);
  assert.equal(result.length, 1);
  assert.equal(result[0].title, "存活");
});

// ── Non-plain feed objects are rejected ────────────────────────────────────

test("Date and class instance feeds are not treated as plain objects", () => {
  const base = feed([mediaItem()]);
  const dateFeed = new Date("2026-12-10T03:00:00Z");
  Object.assign(dateFeed, {
    schema_version: 1,
    operating_state: "ACTIVE",
    stale: false,
    generated_at: "2026-12-10T03:00:00Z",
    items: [],
  });
  class FeedLike {
    constructor() {
      this.schema_version = 1;
      this.operating_state = "ACTIVE";
      this.stale = false;
      this.generated_at = "2026-12-10T03:00:00Z";
      this.items = [];
    }
  }
  assert.equal(isPoliceNewsFeedUsable(dateFeed, now), false);
  assert.equal(isPoliceNewsFeedUsable(new FeedLike(), now), false);
  assert.deepEqual(selectPoliceNews(dateFeed, "", now), []);
  assert.deepEqual(selectPoliceNews(new FeedLike(), "", now), []);
});
