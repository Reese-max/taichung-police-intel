import assert from "node:assert/strict";
import test from "node:test";
import gateway from "../workers/query-gateway/src/index.js";
import { encodeCursor } from "../workers/query-gateway/src/national.js";

let sequence = 0;
function fakeDB(rows = [], { countValue = 0, countThrows = false } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return { bind(...values) {
        calls.push({ sql, values });
        return {
          all: async () => ({ success: true, results: rows }),
          first: async () => {
            if (sql.includes("COUNT(*)")) {
              if (countThrows) throw new Error("count failed");
              return { total: countValue };
            }
            return rows[0] ?? null;
          },
        };
      } };
    },
  };
}
const row = (id, event_date = "2026-11-18") => ({ id, event_date, title: "測試標題",
  source_id: "N-COUNCIL-KHH", official_url: "https://example.gov.tw/" });
async function request(path, db, options = {}) {
  const headers = { "CF-Connecting-IP": `fixture-${++sequence}`, ...options.headers };
  return gateway.fetch(new Request(`https://gateway.example${path}`, { ...options, headers }), {
    NATIONAL_DB: db, ALLOWED_ORIGINS: "https://allowed.example",
  });
}
const countCalls = db => db.calls.filter(call => call.sql.includes("COUNT(*)"));

test("short keyword with jurisdiction reports a capped total when a next page exists", async () => {
  const db = fakeDB([row(3), row(2), row(1)], { countValue: 1001 });
  const response = await request("/national/search?q=" + encodeURIComponent("詐騙")
    + "&jurisdiction=" + encodeURIComponent("高雄市") + "&limit=2", db);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.records.length, 2);
  assert.equal(typeof body.next_cursor, "string");
  assert.equal(body.total, 1000);
  assert.equal(body.total_capped, true);
  const counts = countCalls(db);
  assert.equal(counts.length, 1);
  assert.ok(counts[0].sql.includes("LIMIT 1001"));
  assert.ok(counts[0].values.includes("%詐騙%"));
  assert.ok(counts[0].values.includes("高雄市"));
});

test("short keyword with jurisdiction reports the capped count value", async () => {
  const db = fakeDB([row(3), row(2), row(1)], { countValue: 57 });
  const response = await request("/national/search?q=" + encodeURIComponent("詐騙")
    + "&jurisdiction=" + encodeURIComponent("高雄市") + "&limit=2", db);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.total, 57);
  assert.equal(body.total_capped, false);
});

test("short keyword with jurisdiction reports the exact count when every result fits", async () => {
  const db = fakeDB([row(2), row(1)]);
  const response = await request("/national/search?q=" + encodeURIComponent("詐騙")
    + "&jurisdiction=" + encodeURIComponent("高雄市"), db);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.total, 2);
  assert.equal(body.total_capped, false);
  assert.equal(body.next_cursor, null);
  assert.equal(countCalls(db).length, 0);
  assert.equal(db.calls.length, 1);
});

test("short keyword without a jurisdiction reports no total when a next page exists", async () => {
  const db = fakeDB([row(3), row(2), row(1)]);
  const response = await request("/national/search?q=" + encodeURIComponent("詐騙") + "&limit=2", db);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal("total" in body, false);
  assert.equal(countCalls(db).length, 0);
});

test("short keyword with jurisdiction on a cursor page reports no total", async () => {
  const db = fakeDB([row(1)]);
  const response = await request("/national/search?q=" + encodeURIComponent("詐騙")
    + "&jurisdiction=" + encodeURIComponent("高雄市")
    + "&cursor=" + encodeCursor({ id: 5, event_date: "2026-11-18" }), db);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal("total" in body, false);
  assert.equal(countCalls(db).length, 0);
});

test("a failing count still returns the page without a total", async () => {
  const db = fakeDB([row(3), row(2), row(1)], { countThrows: true });
  const response = await request("/national/search?q=" + encodeURIComponent("詐騙")
    + "&jurisdiction=" + encodeURIComponent("高雄市") + "&limit=2", db);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.records.length, 2);
  assert.equal("total" in body, false);
});
