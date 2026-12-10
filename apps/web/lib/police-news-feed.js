// apps/web/lib/police-news-feed.js
// Pure selection helper for the police news feed envelope.
// No side effects, never throws.

import { isUnifiedHost } from "./national-search.js";

export const POLICE_NEWS_MAX_ITEMS = 5;
export const POLICE_NEWS_MAX_AGE_HOURS = 48;
export const POLICE_NEWS_FEED_URL =
  "https://taiwan-intel-dashboard.pages.dev/data/govintel-discovery.json";
export const POLICE_NEWS_FEED_PATH = "/data/govintel-discovery.json";
export const POLICE_NEWS_FEED_MAX_CHARS = 262144;

const MAX_AGE_MS = POLICE_NEWS_MAX_AGE_HOURS * 60 * 60 * 1000;
const MAX_FUTURE_MS = 5 * 60 * 1000;
const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;
const DEFAULT_PUBLISHER = "媒體未標示";

function safeProp(object, key) {
  try {
    return object[key];
  } catch {
    return undefined;
  }
}

function isFiniteDate(value) {
  try {
    return value instanceof Date && Number.isFinite(value.getTime());
  } catch {
    return false;
  }
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function parseTaipeiDate(value) {
  if (typeof value !== "string") return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  try {
    return new Date(ms + TAIPEI_OFFSET_MS).toISOString().slice(0, 10);
  } catch {
    return null;
  }
}

export function isPoliceNewsFeedUsable(feed, now = new Date()) {
  try {
    if (!isFiniteDate(now)) return false;

    if (!isPlainObject(feed)) return false;
    if (safeProp(feed, "schema_version") !== 1) return false;
    if (safeProp(feed, "operating_state") !== "ACTIVE") return false;
    if (safeProp(feed, "stale") !== false) return false;

    const generatedAt = safeProp(feed, "generated_at");
    if (typeof generatedAt !== "string") return false;
    const generatedMs = Date.parse(generatedAt);
    if (!Number.isFinite(generatedMs)) return false;

    const nowMs = now.getTime();
    if (nowMs - generatedMs > MAX_AGE_MS) return false;
    if (generatedMs - nowMs > MAX_FUTURE_MS) return false;

    if (!Array.isArray(safeProp(feed, "items"))) return false;
    return true;
  } catch {
    return false;
  }
}

export function selectPoliceNews(feed, keyword, now = new Date()) {
  try {
    if (!isPoliceNewsFeedUsable(feed, now)) return [];

    let kw = "";
    if (typeof keyword === "string") {
      kw = keyword.trim();
      if (kw.length > 1000) return [];
    }
    const kwLower = kw.toLowerCase();

    const seen = new Set();
    const result = [];
    const items = safeProp(feed, "items");

    for (const item of items) {
      if (result.length >= POLICE_NEWS_MAX_ITEMS) break;

      // The feed must be a plain non-array object, but an item only needs to
      // be a non-null object; arrays are not excluded here.
      if (item === null || typeof item !== "object") continue;

      try {
        const authority = safeProp(item, "authority");
        if (authority !== "media") continue;

        const titleRaw = safeProp(item, "title");
        if (typeof titleRaw !== "string") continue;
        const title = titleRaw.trim();
        if (title.length === 0) continue;

        const sourceUrlRaw = safeProp(item, "source_url");
        if (typeof sourceUrlRaw !== "string") continue;

        let parsedUrl;
        try {
          parsedUrl = new URL(sourceUrlRaw);
        } catch {
          continue;
        }
        if (parsedUrl.protocol !== "https:") continue;

        if (kwLower !== "" && !title.toLowerCase().includes(kwLower)) continue;
        if (seen.has(sourceUrlRaw)) continue;

        const date =
          parseTaipeiDate(safeProp(item, "event_time")) ??
          parseTaipeiDate(safeProp(item, "observed_at"));

        const publisherName = safeProp(item, "publisher_name");
        const publisher =
          typeof publisherName === "string" && publisherName.trim().length > 0
            ? publisherName.trim()
            : DEFAULT_PUBLISHER;

        seen.add(sourceUrlRaw);
        result.push({ title, publisher, date, url: sourceUrlRaw });
      } catch {
        continue;
      }
    }

    return result;
  } catch {
    return [];
  }
}

export function policeNewsFeedUrl(hostname) {
  try {
    const host =
      hostname === undefined ? globalThis.location?.hostname : hostname;
    if (isUnifiedHost(host)) {
      return "https://" + host.toLowerCase() + POLICE_NEWS_FEED_PATH;
    }
    return POLICE_NEWS_FEED_URL;
  } catch {
    return POLICE_NEWS_FEED_URL;
  }
}

export async function fetchPoliceNewsFeed(options = {}) {
  try {
    const opts =
      options !== null && typeof options === "object" ? options : {};

    const fetchImpl =
      opts.fetchImpl === undefined ? globalThis.fetch : opts.fetchImpl;
    if (typeof fetchImpl !== "function") return null;

    const url = opts.url === undefined ? policeNewsFeedUrl() : opts.url;
    if (typeof url !== "string") return null;
    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch {
      return null;
    }
    if (parsedUrl.protocol !== "https:") return null;

    const timeoutMs =
      typeof opts.timeoutMs === "number" &&
      Number.isFinite(opts.timeoutMs) &&
      opts.timeoutMs >= 1 &&
      opts.timeoutMs <= 30000
        ? opts.timeoutMs
        : 8000;

    const now = opts.now === undefined ? new Date() : opts.now;

    let response;
    try {
      response = await fetchImpl(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      return null;
    }

    if (response === null || typeof response !== "object") return null;
    if (response.ok !== true) return null;

    let text;
    try {
      text = await response.text();
    } catch {
      return null;
    }
    if (typeof text !== "string") return null;
    if (text.length > POLICE_NEWS_FEED_MAX_CHARS) return null;

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return null;
    }

    return isPoliceNewsFeedUsable(parsed, now) ? parsed : null;
  } catch {
    return null;
  }
}
