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

let sequence = 0;
function request(path, db) {
  return gateway.fetch(new Request("https://gateway.example" + path, { headers: { "CF-Connecting-IP": "recent-" + ++sequence } }),
    { NATIONAL_DB: db, ALLOWED_ORIGINS: "https://allowed.example" });
}

test("sort=recent orders by stable import id and does not emit a cursor", async () => {
  const db = database(25);
  try {
    const response = await request("/national/search?sort=recent", db);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.records.map(row => row.id), Array.from({ length: 20 }, (_, index) => 25 - index));
    assert.equal(body.next_cursor, null);

    const normal = await (await request("/national/search", db)).json();
    assert.deepEqual(normal.records.map(row => row.id), Array.from({ length: 20 }, (_, index) => index + 1));
  } finally { db.sqlite.close(); }
});

test("sort validation rejects other values, blank values, duplicates, and cursor combinations", async () => {
  const db = database();
  try {
    for (const query of ["sort=old", "sort=", "sort=recent&sort=old", "sort=old&sort=recent", "sort=recent&sort=recent", "sort=recent&cursor=abc"]) {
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
