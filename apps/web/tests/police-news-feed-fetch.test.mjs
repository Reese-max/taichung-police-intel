import assert from "node:assert/strict";
import test from "node:test";

import {
  POLICE_NEWS_FEED_URL,
  POLICE_NEWS_FEED_MAX_CHARS,
  fetchPoliceNewsFeed,
} from "../lib/police-news-feed.js";

const now = new Date("2026-12-10T04:00:00Z");

function feed(overrides = {}) {
  return {
    schema_version: 1,
    generated_at: "2026-12-10T03:00:00Z",
    operating_state: "ACTIVE",
    stale: false,
    items: [],
    ...overrides,
  };
}

function fakeFetch(body, overrides = {}) {
  const calls = [];
  const fn = async (...args) => {
    calls.push(args);
    return {
      ok: true,
      text: async () => body,
      ...overrides,
    };
  };
  return { fn, calls };
}

// ── Constants ──────────────────────────────────────────────────────────────

test("feed constants export the expected values", () => {
  assert.equal(
    POLICE_NEWS_FEED_URL,
    "https://taiwan-intel-dashboard.pages.dev/data/govintel-discovery.json",
  );
  assert.equal(POLICE_NEWS_FEED_MAX_CHARS, 262144);
});

// ── Happy path ─────────────────────────────────────────────────────────────

test("valid feed resolves to the parsed object and calls fetch once", async () => {
  const f = feed();
  const { fn, calls } = fakeFetch(JSON.stringify(f));
  const result = await fetchPoliceNewsFeed({ fetchImpl: fn, now });
  assert.deepEqual(result, f);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], POLICE_NEWS_FEED_URL);
  assert.equal(calls[0][1].cache, "no-store");
  assert.ok(calls[0][1].signal);
});

test("custom url is passed through to fetch", async () => {
  const { fn, calls } = fakeFetch(JSON.stringify(feed()));
  const result = await fetchPoliceNewsFeed({
    fetchImpl: fn,
    url: "https://example.test/feed.json",
    now,
  });
  assert.notEqual(result, null);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "https://example.test/feed.json");
});

// ── URL validation ─────────────────────────────────────────────────────────

test("non-https and unparseable urls return null without calling fetch", async () => {
  for (const url of ["http://example.test/feed.json", "not a url"]) {
    const { fn, calls } = fakeFetch(JSON.stringify(feed()));
    const result = await fetchPoliceNewsFeed({ fetchImpl: fn, url, now });
    assert.equal(result, null, url);
    assert.equal(calls.length, 0, url);
  }
});

test("non-function fetchImpl returns null", async () => {
  assert.equal(await fetchPoliceNewsFeed({ fetchImpl: 123, now }), null);
});

// ── Fetch / response failures ──────────────────────────────────────────────

test("fetch rejection returns null", async () => {
  const fn = async () => {
    throw new Error("network down");
  };
  assert.equal(await fetchPoliceNewsFeed({ fetchImpl: fn, now }), null);
});

test("response with ok false returns null", async () => {
  const { fn } = fakeFetch(JSON.stringify(feed()), {
    ok: false,
    status: 500,
  });
  assert.equal(await fetchPoliceNewsFeed({ fetchImpl: fn, now }), null);
});

test("text() rejection returns null", async () => {
  const fn = async () => ({
    ok: true,
    text: async () => {
      throw new Error("read failed");
    },
  });
  assert.equal(await fetchPoliceNewsFeed({ fetchImpl: fn, now }), null);
});

test("non-json body returns null", async () => {
  const { fn } = fakeFetch("{not json");
  assert.equal(await fetchPoliceNewsFeed({ fetchImpl: fn, now }), null);
});

test("body over POLICE_NEWS_FEED_MAX_CHARS returns null", async () => {
  const { fn } = fakeFetch("x".repeat(POLICE_NEWS_FEED_MAX_CHARS + 1));
  assert.equal(await fetchPoliceNewsFeed({ fetchImpl: fn, now }), null);
});

// ── Unusable feeds ─────────────────────────────────────────────────────────

test("unusable feeds resolve to null", async () => {
  const cases = [
    feed({ operating_state: "PAUSED" }),
    feed({ stale: true }),
    feed({ generated_at: "2026-12-08T03:00:00Z" }),
  ];
  for (const f of cases) {
    const { fn } = fakeFetch(JSON.stringify(f));
    const result = await fetchPoliceNewsFeed({ fetchImpl: fn, now });
    assert.equal(result, null, JSON.stringify(f));
  }
});

// ── Options edge cases ─────────────────────────────────────────────────────

test("null options and missing options resolve to null when fetch rejects", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("offline");
  };
  try {
    assert.equal(await fetchPoliceNewsFeed(null), null);
    assert.equal(await fetchPoliceNewsFeed(), null);
  } finally {
    globalThis.fetch = original;
  }
});
