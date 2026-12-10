import assert from "node:assert/strict";
import test from "node:test";

import {
  POLICE_NEWS_FEED_PATH,
  POLICE_NEWS_FEED_URL,
  policeNewsFeedUrl,
  fetchPoliceNewsFeed,
} from "../lib/police-news-feed.js";

const now = new Date("2026-12-10T04:00:00Z");

const feed = {
  schema_version: 1,
  generated_at: "2026-12-10T03:00:00Z",
  operating_state: "ACTIVE",
  stale: false,
  items: [],
};

function recordingFetch(body) {
  const calls = [];
  const fn = async (...args) => {
    calls.push(args);
    return { ok: true, text: async () => body };
  };
  return { fn, calls };
}

// ── Constants ──────────────────────────────────────────────────────────────

test("POLICE_NEWS_FEED_PATH is the same-origin feed path", () => {
  assert.equal(POLICE_NEWS_FEED_PATH, "/data/govintel-discovery.json");
});

// ── policeNewsFeedUrl ──────────────────────────────────────────────────────

test("unified host returns the same-origin feed url", () => {
  assert.equal(
    policeNewsFeedUrl("police-knowledge.pages.dev"),
    "https://police-knowledge.pages.dev/data/govintel-discovery.json",
  );
});

test("unified host subdomain is lowercased", () => {
  assert.equal(
    policeNewsFeedUrl("ABC.Police-Knowledge.pages.dev"),
    "https://abc.police-knowledge.pages.dev/data/govintel-discovery.json",
  );
});

test("non-unified hosts fall back to the absolute feed url", () => {
  const cases = [
    "reese-max.github.io",
    "taiwan-intel-dashboard.pages.dev",
    "localhost",
    "evilpolice-knowledge.pages.dev",
    "police-knowledge.pages.dev.example.com",
    "",
    undefined,
    null,
    123,
  ];
  for (const hostname of cases) {
    assert.equal(policeNewsFeedUrl(hostname), POLICE_NEWS_FEED_URL, String(hostname));
  }
});

// ── fetchPoliceNewsFeed default url ────────────────────────────────────────

test("fetchPoliceNewsFeed uses the same-origin url on the unified host", async () => {
  globalThis.location = { hostname: "police-knowledge.pages.dev" };
  try {
    const { fn, calls } = recordingFetch(JSON.stringify(feed));
    const result = await fetchPoliceNewsFeed({ fetchImpl: fn, now });
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0][0],
      "https://police-knowledge.pages.dev/data/govintel-discovery.json",
    );
    assert.deepEqual(result, feed);
  } finally {
    delete globalThis.location;
  }
});

test("fetchPoliceNewsFeed uses the absolute url without location", async () => {
  const { fn, calls } = recordingFetch(JSON.stringify(feed));
  const result = await fetchPoliceNewsFeed({ fetchImpl: fn, now });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], POLICE_NEWS_FEED_URL);
  assert.deepEqual(result, feed);
});

test("explicit opts.url wins over the unified host default", async () => {
  globalThis.location = { hostname: "police-knowledge.pages.dev" };
  try {
    const { fn, calls } = recordingFetch(JSON.stringify(feed));
    const result = await fetchPoliceNewsFeed({
      fetchImpl: fn,
      url: "https://example.org/feed.json",
      now,
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], "https://example.org/feed.json");
    assert.deepEqual(result, feed);
  } finally {
    delete globalThis.location;
  }
});
