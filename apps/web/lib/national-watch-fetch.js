import { buildSearchUrl, validateNationalResponse } from "./national-search.js";
import { unseenRecords } from "./national-watches.js";

const FIRST_PAGE_SIZE = 20;

async function fetchSearch(url, fetchImpl, signal) {
  const response = await fetchImpl(url, { cache: "no-store", signal });
  let json;
  try { json = await response.json(); }
  catch { throw Object.assign(new Error(), { status: response.status, code: "INVALID_RESPONSE" }); }
  if (!response.ok) throw Object.assign(new Error(), { status: response.status, code: json?.error });
  return validateNationalResponse(json);
}

// sort=recent is deliberately a first page only. When that page cannot prove
// that it contains every unseen id, fall back to the cursorable default order
// and scan all pages, deduplicating rows the gateway repeats across cursors.
export async function fetchAllUnseenNationalRecords(watch, gateway, { fetchImpl = globalThis.fetch, signal } = {}) {
  const recent = await fetchSearch(buildSearchUrl(gateway, { ...watch.filters, sort: "recent" }), fetchImpl, signal);
  const found = new Map(unseenRecords(watch, recent.records).map(row => [row.id, row]));
  const oldestRecentId = recent.records.at(-1)?.id ?? 0;
  const recentIsComplete = recent.records.length < FIRST_PAGE_SIZE || oldestRecentId <= watch.last_seen_id;
  if (!recentIsComplete) {
    let cursor = null;
    const seenCursors = new Set();
    for (;;) {
      const page = await fetchSearch(buildSearchUrl(gateway, watch.filters, cursor), fetchImpl, signal);
      for (const row of unseenRecords(watch, page.records)) found.set(row.id, row);
      if (!page.next_cursor) break;
      if (seenCursors.has(page.next_cursor)) throw Object.assign(new Error(), { code: "INVALID_RESPONSE" });
      seenCursors.add(page.next_cursor);
      cursor = page.next_cursor;
    }
  }
  return { records: [...found.values()].sort((a, b) => b.id - a.id), complete: true };
}
