import { buildSearchUrl, validateNationalResponse } from "./national-search.js";
import { unseenRecords } from "./national-watches.js";

async function fetchSearch(url, fetchImpl, signal) {
  const response = await fetchImpl(url, { cache: "no-store", signal });
  let json;
  try { json = await response.json(); }
  catch { throw Object.assign(new Error(), { status: response.status, code: "INVALID_RESPONSE" }); }
  if (!response.ok) throw Object.assign(new Error(), { status: response.status, code: json?.error });
  return validateNationalResponse(json);
}

// Watches poll the import order only: ids are monotone, so reaching the watch's
// last seen id proves every newer matching row has already been collected.
export async function fetchAllUnseenNationalRecords(watch, gateway, { fetchImpl = globalThis.fetch, signal } = {}) {
  const found = new Map();
  const seenCursors = new Set();
  let cursor = null;
  for (;;) {
    const page = await fetchSearch(buildSearchUrl(gateway, { ...watch.filters, sort: "recent" }, cursor), fetchImpl, signal);
    for (const row of unseenRecords(watch, page.records)) found.set(row.id, row);
    const oldestRecentId = page.records.at(-1)?.id;
    if ((oldestRecentId !== undefined && oldestRecentId <= watch.last_seen_id) || !page.next_cursor) break;
    if (seenCursors.has(page.next_cursor)) throw Object.assign(new Error(), { code: "INVALID_RESPONSE" });
    seenCursors.add(page.next_cursor);
    cursor = page.next_cursor;
  }
  return { records: [...found.values()].sort((a, b) => b.id - a.id), complete: true };
}
