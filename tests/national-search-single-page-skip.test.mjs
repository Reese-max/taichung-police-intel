import assert from "node:assert/strict";
import test from "node:test";
import gateway from "../workers/query-gateway/src/index.js";

let sequence = 0;
function fakeDB(rows = []) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return { bind(...values) {
        calls.push({ sql, values });
        return {
          all: async () => sql.includes("GROUP BY")
            ? { success: true, results: [{ jurisdiction: "臺中市", n: 40 }] }
            : { success: true, results: rows },
          first: async () => (sql.includes("COUNT(*)") ? { total: 40 } : rows[0] ?? null),
        };
      } };
    },
  };
}
const row = (id, jurisdiction) => ({ id, event_date: "2026-11-18", title: "測試標題",
  source_id: "N-COUNCIL-TXG", official_url: "https://example.gov.tw/", jurisdiction });
async function request(path, db, options = {}) {
  const headers = { "CF-Connecting-IP": `fixture-${++sequence}`, ...options.headers };
  return gateway.fetch(new Request(`https://gateway.example${path}`, { ...options, headers }), {
    NATIONAL_DB: db, ALLOWED_ORIGINS: "https://allowed.example",
  });
}

test("a complete first page derives the total and jurisdiction counts without extra queries", async () => {
  const db = fakeDB([row(1, "臺中市"), row(2, "臺北市"), row(3, "臺中市")]);
  const response = await request("/national/search?q=" + encodeURIComponent("監視器") + "&facet=jurisdiction", db);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.total, 3);
  assert.equal(body.total_capped, false);
  assert.equal(body.next_cursor, null);
  assert.deepEqual(body.jurisdiction_counts, [
    { jurisdiction: "臺中市", count: 2 },
    { jurisdiction: "臺北市", count: 1 },
  ]);
  assert.equal(db.calls.length, 1);
});

test("a complete first page groups a non-string jurisdiction as null and sorts it first", async () => {
  const db = fakeDB([row(1, "高雄市"), row(2, null), row(3, "臺北市")]);
  const response = await request("/national/search?q=" + encodeURIComponent("監視器") + "&facet=jurisdiction", db);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.jurisdiction_counts, [
    { jurisdiction: null, count: 1 },
    { jurisdiction: "臺北市", count: 1 },
    { jurisdiction: "高雄市", count: 1 },
  ]);
});

test("an empty complete page reports a zero total and empty jurisdiction counts", async () => {
  const db = fakeDB([]);
  const response = await request("/national/search?q=" + encodeURIComponent("監視器") + "&facet=jurisdiction", db);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.total, 0);
  assert.deepEqual(body.jurisdiction_counts, []);
  assert.equal(db.calls.length, 1);
});

test("a complete topic page derives the total without extra queries", async () => {
  const db = fakeDB([row(1, "臺中市"), row(2, "臺中市")]);
  const response = await request("/national/search?topic=police&facet=jurisdiction", db);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.total, 2);
  assert.equal(db.calls.length, 1);
});

test("a partial first page still runs the count and facet queries", async () => {
  const db = fakeDB([row(1, "臺中市"), row(2, "臺北市"), row(3, "臺中市")]);
  const response = await request("/national/search?q=" + encodeURIComponent("監視器") + "&facet=jurisdiction&limit=2", db);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(db.calls.length, 3);
  assert.ok(db.calls.some(call => call.sql.includes("COUNT(*) AS total")));
  assert.ok(db.calls.some(call => call.sql.includes("GROUP BY jurisdiction")));
  assert.equal(body.total, 40);
  assert.deepEqual(body.jurisdiction_counts, [{ jurisdiction: "臺中市", count: 40 }]);
});

test("a complete page without a facet parameter adds no jurisdiction counts", async () => {
  const db = fakeDB([row(1, "臺中市")]);
  const response = await request("/national/search?q=" + encodeURIComponent("監視器"), db);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal("jurisdiction_counts" in body, false);
  assert.equal(db.calls.length, 1);
});
