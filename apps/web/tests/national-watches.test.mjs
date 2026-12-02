import assert from "node:assert/strict";
import test from "node:test";
import {
  NATIONAL_WATCH_STORAGE_KEY,
  addNationalWatch,
  emptyNationalWatches,
  loadNationalWatches,
  markNationalWatchSeen,
  nationalWatchLabel,
  removeNationalWatch,
  saveNationalWatches,
  unseenRecords,
} from "../lib/national-watches.js";
import { fetchAllUnseenNationalRecords } from "../lib/national-watch-fetch.js";

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: key => data.has(key) ? data.get(key) : null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
  };
}

test("empty state round-trips through browser storage without mutation", () => {
  const storage = memoryStorage();
  assert.deepEqual(loadNationalWatches(storage), { schema_version: 1, watches: [] });
  const state = emptyNationalWatches();
  const frozen = JSON.parse(JSON.stringify(state));
  saveNationalWatches(state, storage);
  assert.deepEqual(state, frozen);
  assert.deepEqual(loadNationalWatches(storage), frozen);
  assert.equal(storage.data.has(NATIONAL_WATCH_STORAGE_KEY), true);
});

test("corrupt JSON and invalid shapes throw a Chinese error", () => {
  for (const value of ["not-json", "{}", JSON.stringify({ schema_version: 1, watches: [{}] }), JSON.stringify({ schema_version: 2, watches: [] })]) {
    assert.throws(() => loadNationalWatches(memoryStorage({ [NATIONAL_WATCH_STORAGE_KEY]: value })), /全國追蹤資料格式不正確/);
  }
});

test("add normalizes filters, baselines seen ids, rejects invalid input, and never mutates", () => {
  const now = new Date("2026-12-02T03:04:05.000Z");
  const empty = emptyNationalWatches();
  const state = addNationalWatch(empty, { q: "  交通安全  ", jurisdiction: " 臺中市 ", kind: "bill", from: " ", to: "" }, now, [{ id: 7 }, { id: 12 }, { id: 3 }]);
  assert.deepEqual(empty, { schema_version: 1, watches: [] });
  assert.equal(state.watches.length, 1);
  assert.deepEqual(state.watches[0].filters, { q: "交通安全", jurisdiction: "臺中市", kind: "bill" });
  assert.equal(state.watches[0].created_at, now.toISOString());
  assert.equal(state.watches[0].last_seen_id, 12);
  assert.equal(typeof state.watches[0].id, "string");

  const sorted = addNationalWatch(empty, { q: "交通", sort: "recent" }, now);
  assert.deepEqual(sorted.watches[0].filters, { q: "交通" });

  for (const filters of [{}, { from: "2026-01-01" }, { q: " " }, { q: 1 }, { q: "x", source_id: "secret" }]) {
    assert.throws(() => addNationalWatch(empty, filters, now), /追蹤|關鍵字/);
  }
});

test("a topic-only police watch is valid, labeled, and rejects other topics", () => {
  const now = new Date("2026-12-03T00:00:00.000Z");
  const state = addNationalWatch(emptyNationalWatches(), { topic: " police " }, now);
  assert.deepEqual(state.watches[0].filters, { topic: "police" });
  assert.equal(nationalWatchLabel(state.watches[0]), "主題：警政相關");
  assert.throws(() => addNationalWatch(emptyNationalWatches(), { topic: "traffic" }, now), /topic|追蹤/);
  const stored = memoryStorage({ [NATIONAL_WATCH_STORAGE_KEY]: JSON.stringify({
    schema_version: 1,
    watches: [{ id: "watch-1", filters: { topic: "traffic" }, created_at: now.toISOString(), last_seen_id: 0 }],
  }) });
  assert.throws(() => loadNationalWatches(stored), /全國追蹤資料格式不正確/);
});

test("the same normalized filters are tracked only once and at most twenty watches are kept", () => {
  const now = new Date("2026-12-02T00:00:00.000Z");
  let state = addNationalWatch(emptyNationalWatches(), { q: " 交通 ", kind: "" }, now);
  const duplicate = addNationalWatch(state, { kind: "", q: "交通  " }, new Date("2026-12-03T00:00:00.000Z"));
  assert.equal(duplicate, state);
  assert.equal(state.watches.length, 1);
  for (let index = state.watches.length; index < 20; index += 1) {
    state = addNationalWatch(state, { q: `交通 ${index}` }, now);
  }
  assert.equal(state.watches.length, 20);
  assert.throws(() => addNationalWatch(state, { q: "第 21 筆" }, now), /20/);
  // A stored state over the limit (edited by hand or an older build) is rejected on load and on save.
  const over = { ...state, watches: [...state.watches, { ...state.watches[0], id: "extra-21", filters: { q: "第 21 筆" } }] };
  assert.throws(() => loadNationalWatches(memoryStorage({ [NATIONAL_WATCH_STORAGE_KEY]: JSON.stringify(over) })), /20/);
  assert.throws(() => saveNationalWatches(over, memoryStorage({})), /20/);
});

test("remove, unseen comparison, and mark seen are immutable and never move backwards", () => {
  const now = new Date("2026-12-02T00:00:00.000Z");
  let state = addNationalWatch(emptyNationalWatches(), { q: "交通" }, now, [{ id: 10 }]);
  const id = state.watches[0].id;
  assert.deepEqual(unseenRecords(state.watches[0], [{ id: 8 }, { id: 11 }, { id: 12 }]).map(row => row.id), [11, 12]);
  const marked = markNationalWatchSeen(state, id, [{ id: 11 }, { id: 14 }], now);
  assert.equal(marked.watches[0].last_seen_id, 14);
  assert.equal(state.watches[0].last_seen_id, 10);
  assert.equal(markNationalWatchSeen(marked, id, [{ id: 3 }], now), marked);
  assert.equal(markNationalWatchSeen(marked, "missing", [{ id: 99 }], now), marked);
  const removed = removeNationalWatch(marked, id);
  assert.deepEqual(removed.watches, []);
  assert.equal(removeNationalWatch(removed, id), removed);
});

test("watch labels use readable values and kind labels", () => {
  const state = addNationalWatch(emptyNationalWatches(), { q: "監視器", jurisdiction: "高雄市", kind: "ly_interp", from: "2026-01-01", to: "2026-01-31" }, new Date("2026-12-02T00:00:00.000Z"));
  const label = nationalWatchLabel(state.watches[0]);
  assert.equal(label, "關鍵字「監視器」 · 縣市／機關：高雄市 · 類型：立法院質詢 · 日期：2026-01-01～2026-01-31");
});

test("watch fetching pages only through recent cursors when more than one page is new", async () => {
  const rows = Array.from({ length: 25 }, (_, index) => ({ id: index + 1 }));
  const urls = [];
  const fetchImpl = async input => {
    const url = new URL(String(input));
    urls.push(url);
    assert.equal(url.searchParams.get("sort"), "recent");
    const cursor = url.searchParams.get("cursor");
    if (cursor === null) return Response.json({ records: [...rows].reverse().slice(0, 20), next_cursor: "recent-6" });
    if (cursor === "recent-6") return Response.json({ records: rows.slice(0, 5).reverse(), next_cursor: null });
    throw new Error("unexpected cursor");
  };
  const watch = { id: "watch-1", filters: { q: "交通" }, created_at: "2026-12-01T00:00:00.000Z", last_seen_id: 0 };
  const result = await fetchAllUnseenNationalRecords(watch, "https://gateway.example", { fetchImpl });
  assert.deepEqual(result.records.map(row => row.id), Array.from({ length: 25 }, (_, index) => 25 - index));
  assert.equal(urls.length, 2);
  assert.equal(urls[1].searchParams.get("cursor"), "recent-6");
});

test("watch polling stops after the page whose oldest id reaches last_seen_id", async () => {
  const rows = Array.from({ length: 25 }, (_, index) => ({ id: index + 1 }));
  const calls = [];
  const fetchImpl = async input => {
    const url = new URL(String(input));
    calls.push(url);
    const cursor = url.searchParams.get("cursor");
    if (cursor === null) return Response.json({ records: [...rows].reverse().slice(0, 20), next_cursor: "recent-6" });
    if (cursor === "recent-6") return Response.json({ records: rows.slice(0, 5).reverse(), next_cursor: "recent-1" });
    throw new Error("polling continued beyond last_seen_id");
  };
  const watch = { id: "watch-1", filters: { q: "交通" }, created_at: "2026-12-01T00:00:00.000Z", last_seen_id: 3 };
  const result = await fetchAllUnseenNationalRecords(watch, "https://gateway.example", { fetchImpl });
  assert.deepEqual(result.records.map(row => row.id), Array.from({ length: 22 }, (_, index) => 25 - index));
  assert.equal(calls.length, 2);
  assert.equal(calls.every(url => url.searchParams.get("sort") === "recent"), true);
});

test("watch fetching stops without extra pages when the first page reaches last_seen_id", async () => {
  const rows = Array.from({ length: 25 }, (_, index) => ({ id: index + 1 }));
  const calls = [];
  const fetchImpl = async input => {
    calls.push(new URL(String(input)));
    return Response.json({ records: [...rows].reverse().slice(0, 20), next_cursor: "recent-6" });
  };
  const watch = { id: "watch-1", filters: { q: "交通" }, created_at: "2026-12-01T00:00:00.000Z", last_seen_id: 6 };
  const result = await fetchAllUnseenNationalRecords(watch, "https://gateway.example", { fetchImpl });
  assert.deepEqual(result.records.map(row => row.id), Array.from({ length: 19 }, (_, index) => 25 - index));
  assert.equal(calls.length, 1);
});

test("watch fetching rejects a repeated recent cursor", async () => {
  const fetchImpl = async () => Response.json({
    records: Array.from({ length: 20 }, (_, index) => ({ id: 40 - index })),
    next_cursor: "repeated",
  });
  const watch = { id: "watch-1", filters: { q: "交通" }, created_at: "2026-12-01T00:00:00.000Z", last_seen_id: 0 };
  await assert.rejects(() => fetchAllUnseenNationalRecords(watch, "https://gateway.example", { fetchImpl }), { code: "INVALID_RESPONSE" });
});
