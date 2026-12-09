// apps/web/lib/police-news-feed.js
// Pure selection helper for the police news feed envelope.
// No imports, no side effects, never throws.

export const POLICE_NEWS_MAX_ITEMS = 5;
export const POLICE_NEWS_MAX_AGE_HOURS = 48;

const MAX_AGE_MS = POLICE_NEWS_MAX_AGE_HOURS * 60 * 60 * 1000;
const MAX_FUTURE_MS = 5 * 60 * 1000;
const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;
const DEFAULT_PUBLISHER = "媒體未標示";

function isFiniteDate(value) {
  return value instanceof Date && Number.isFinite(value.getTime());
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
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
  if (!isFiniteDate(now)) return false;

  if (!isPlainObject(feed)) return false;
  if (feed.schema_version !== 1) return false;
  if (feed.operating_state !== "ACTIVE") return false;
  if (feed.stale !== false) return false;

  if (typeof feed.generated_at !== "string") return false;
  const generatedMs = Date.parse(feed.generated_at);
  if (!Number.isFinite(generatedMs)) return false;

  const nowMs = now.getTime();
  if (nowMs - generatedMs > MAX_AGE_MS) return false;
  if (generatedMs - nowMs > MAX_FUTURE_MS) return false;

  if (!Array.isArray(feed.items)) return false;
  return true;
}

export function selectPoliceNews(feed, keyword, now = new Date()) {
  if (!isPoliceNewsFeedUsable(feed, now)) return [];

  let kw = "";
  if (typeof keyword === "string") {
    kw = keyword.trim();
    if (kw.length > 1000) return [];
  }
  const kwLower = kw.toLowerCase();

  const seen = new Set();
  const result = [];

  for (const item of feed.items) {
    if (result.length >= POLICE_NEWS_MAX_ITEMS) break;

    if (item === null || typeof item !== "object" || Array.isArray(item)) continue;
    if (item.authority !== "media") continue;
    if (typeof item.title !== "string") continue;
    const title = item.title.trim();
    if (title.length === 0) continue;
    if (typeof item.source_url !== "string") continue;

    let parsedUrl;
    try {
      parsedUrl = new URL(item.source_url);
    } catch {
      continue;
    }
    if (parsedUrl.protocol !== "https:") continue;

    if (kwLower !== "" && !title.toLowerCase().includes(kwLower)) continue;
    if (seen.has(item.source_url)) continue;

    const date = parseTaipeiDate(item.event_time) ?? parseTaipeiDate(item.observed_at);
    const publisher =
      typeof item.publisher_name === "string" && item.publisher_name.trim().length > 0
        ? item.publisher_name.trim()
        : DEFAULT_PUBLISHER;

    seen.add(item.source_url);
    result.push({ title, publisher, date, url: item.source_url });
  }

  return result;
}
