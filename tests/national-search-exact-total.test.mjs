import assert from "node:assert/strict";
import test from "node:test";
import gateway from "../workers/query-gateway/src/index.js";
import { encodeCursor } from "../workers/query-gateway/src/national.js";

let sequence = 0;
function fakeDB(rows = []) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return { bind(...values) {
        calls.push({ sql, values });
        return { all: async () => ({ success: true, results: rows }), first: async () => rows[0] ?? null };
      } };
    },
  };
}
const row = (id, event_date = "2026-11-18") => ({ id, event_date, title: "測試標題", source_id: "N-COUNCIL-TXG",
  official_url: "https://yishi.tccc.gov.tw/", full_text: "private", content_sha256: "private", internal_secret: "private" });
async function request(path, db, options = {}) {
  const headers = { "CF-Connecting-IP": `fixture-${++sequence}`, ...options.headers };
  return gateway.fetch(new Request(`https://gateway.example${path}`, { ...options, headers }), {
    NATIONAL_DB: db, ALLOWED_ORIGINS: "https://allowed.example",
  });
}

test("short keyword first page reports its exact row count", async () => {
  const db = fakeDB([row(1), row(2)]);
  const response = await request("/national/search?q=" + encodeURIComponent("警察"), db);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.total, 2);
  assert.equal(body.total_capped, false);
  assert.equal(body.next_cursor, null);
  assert.equal(db.calls.length, 1);
});

test("unfiltered first page reports its exact row count", async () => {
  const response = await request("/national/search", fakeDB([row(1)]));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.total, 1);
  assert.equal(body.total_capped, false);
});

test("sort=recent first page reports its exact row count", async () => {
  const response = await request("/national/search?sort=recent", fakeDB([row(1)]));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.total, 1);
  assert.equal(body.total_capped, false);
});

test("empty result page reports total zero", async () => {
  const response = await request("/national/search?q=" + encodeURIComponent("警察"), fakeDB([]));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.total, 0);
  assert.equal(body.total_capped, false);
  assert.deepEqual(body.records, []);
});

test("a first page with a next page reports no exact total", async () => {
  const response = await request("/national/search?q=" + encodeURIComponent("警察") + "&limit=2",
    fakeDB([row(3), row(2), row(1)]));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.records.length, 2);
  assert.equal(typeof body.next_cursor, "string");
  assert.equal("total" in body, false);
});

test("a cursor page reports no exact total", async () => {
  const response = await request("/national/search?q=" + encodeURIComponent("警察") + "&cursor=" + encodeCursor(row(5)),
    fakeDB([row(1)]));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal("total" in body, false);
  assert.equal("total_capped" in body, false);
});
