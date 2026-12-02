import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import gateway from "../../../workers/query-gateway/src/index.js";
import { fetchAllUnseenNationalRecords } from "../lib/national-watch-fetch.js";

function database(rowCount = 3) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`CREATE TABLE records (
    id INTEGER PRIMARY KEY, source_id TEXT, kind TEXT, jurisdiction TEXT, external_id TEXT,
    title TEXT, case_number TEXT, event_date TEXT, authority TEXT, official_url TEXT,
    provider_url TEXT, license TEXT, rights_class TEXT, fetched_at TEXT,
    proposer TEXT, cosigners TEXT, committee TEXT, outcome TEXT
  )`);
  const insert = sqlite.prepare("INSERT INTO records VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
  for (let id = 1; id <= rowCount; id += 1) {
    // Event dates intentionally run opposite to import ids so ordering is observable.
    insert.run(id, "N-TEST", "bill", "全國", String(id), "議案 " + id, null, `2026-02-${String(rowCount - id + 1).padStart(2, "0")}`,
      null, "https://example.org/" + id, null, null, "METADATA_ONLY", "2026-01-01T00:00:00Z", null, null, null, null);
  }
  return {
    sqlite,
    prepare(sql) {
      return { bind(...values) { return {
        all: async () => ({ success: true, results: sqlite.prepare(sql).all(...values) }),
        first: async () => sqlite.prepare(sql).get(...values) ?? null,
      }; } };
    },
  };
}

const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const decode = value => JSON.parse(Buffer.from(value, "base64url").toString("utf8"));

let sequence = 0;
function request(path, db) {
  return gateway.fetch(new Request("https://gateway.example" + path, { headers: { "CF-Connecting-IP": "recent-" + ++sequence } }),
    { NATIONAL_DB: db, ALLOWED_ORIGINS: "https://allowed.example" });
}

test("sort=recent orders by stable import id and pages with its own cursor", async () => {
  const db = database(25);
  try {
    const response = await request("/national/search?sort=recent", db);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.records.map(row => row.id), Array.from({ length: 20 }, (_, index) => 25 - index));
    assert.deepEqual(decode(body.next_cursor), { sort: "recent", id: 6 });

    const second = await (await request(`/national/search?sort=recent&cursor=${body.next_cursor}`, db)).json();
    assert.deepEqual(second.records.map(row => row.id), [5, 4, 3, 2, 1]);
    assert.equal(second.next_cursor, null);

    const normal = await (await request("/national/search", db)).json();
    assert.deepEqual(normal.records.map(row => row.id), Array.from({ length: 20 }, (_, index) => index + 1));
    assert.deepEqual(decode(normal.next_cursor), { date: "2026-02-06", id: 20 });
    const normalSecond = await (await request(`/national/search?cursor=${normal.next_cursor}`, db)).json();
    assert.deepEqual(normalSecond.records.map(row => row.id), [21, 22, 23, 24, 25]);
  } finally { db.sqlite.close(); }
});

test("recent cursors combine with the other search filters", async () => {
  const db = database(25);
  try {
    db.sqlite.prepare("UPDATE records SET kind = 'tender' WHERE id IN (5, 25)").run();
    const first = await (await request("/national/search?kind=bill&sort=recent", db)).json();
    assert.deepEqual(first.records.map(row => row.id), [24, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 4]);
    assert.deepEqual(decode(first.next_cursor), { sort: "recent", id: 4 });
    const second = await (await request(`/national/search?kind=bill&sort=recent&cursor=${first.next_cursor}`, db)).json();
    assert.deepEqual(second.records.map(row => row.id), [3, 2, 1]);
    assert.equal(second.next_cursor, null);
  } finally { db.sqlite.close(); }
});

test("sort validation rejects other values, blank values, and duplicates", async () => {
  const db = database();
  try {
    for (const query of ["sort=old", "sort=", "sort=recent&sort=old", "sort=old&sort=recent", "sort=recent&sort=recent"]) {
      const response = await request("/national/search?" + query, db);
      assert.equal(response.status, 400, query);
      assert.deepEqual(await response.json(), { error: "INVALID_ARGUMENTS" });
    }
  } finally { db.sqlite.close(); }
});

test("cursor validation rejects mixed-up and malformed cursors", async () => {
  const db = database();
  try {
    const dateCursor = encode({ date: "2026-02-01", id: 2 });
    const recentCursor = encode({ sort: "recent", id: 2 });
    for (const query of [
      `sort=recent&cursor=${dateCursor}`,
      `cursor=${recentCursor}`,
      "sort=recent&cursor=abc",
      "cursor=abc",
      `sort=recent&cursor=${encode({ sort: "recent", id: 0 })}`,
      `cursor=${encode({ date: "2026-02-30", id: 2 })}`,
      `sort=recent&cursor=${encode({ sort: "recent", id: 2, date: null })}`,
    ]) {
      const response = await request("/national/search?" + query, db);
      assert.equal(response.status, 400, query);
      assert.deepEqual(await response.json(), { error: "INVALID_ARGUMENTS" });
    }
  } finally { db.sqlite.close(); }
});

test("watch fetching against the real gateway cursor order returns every unseen row beyond the first page", async () => {
  const db = database(25);
  try {
    const fetchImpl = input => gateway.fetch(new Request(String(input), { headers: { "CF-Connecting-IP": "watch-scan-" + ++sequence } }), { NATIONAL_DB: db });
    const watch = { id: "watch-1", filters: { kind: "bill" }, created_at: "2026-12-01T00:00:00.000Z", last_seen_id: 0 };
    const result = await fetchAllUnseenNationalRecords(watch, "https://gateway.example", { fetchImpl });
    assert.deepEqual(result.records.map(row => row.id), Array.from({ length: 25 }, (_, index) => 25 - index));
  } finally { db.sqlite.close(); }
});
