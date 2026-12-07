import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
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

test("search and record expose only public fields, independent of publication snapshot", async () => {
  const expected = "id source_id kind jurisdiction external_id title case_number event_date authority official_url provider_url license rights_class fetched_at proposer cosigners committee outcome".split(" ").sort();
  const db = fakeDB([row(1)]);
  const search = await request("/national/search", db);
  assert.equal(search.status, 200);
  const body = await search.json();
  assert.deepEqual(Object.keys(body.records[0]).sort(), expected);
  assert.equal(body.next_cursor, null);
  assert.deepEqual(Object.keys(await (await request("/national/record/1", db)).json()).sort(), expected);
  assert.equal(db.calls[0].values.at(-1), 21);
  assert.match(db.calls[0].sql, /ORDER BY r.event_date DESC,r.id DESC/);
});

test("limit caps at 50 and keyset cursor round trips including undated rows", async () => {
  const db = fakeDB(Array.from({ length: 51 }, (_, i) => row(100 - i)));
  const response = await request("/national/search?limit=999", db);
  const body = await response.json();
  assert.equal(body.records.length, 50);
  assert.equal(db.calls[0].values.at(-1), 51);
  assert.match(body.next_cursor, /^[A-Za-z0-9_-]+$/);
  const next = fakeDB([]);
  assert.equal((await request(`/national/search?cursor=${body.next_cursor}`, next)).status, 200);
  assert.deepEqual(next.calls[0].values, ["2026-11-18", "2026-11-18", 51, 21]);
  assert.match(next.calls[0].sql, /OR r.event_date IS NULL/);
  const undated = fakeDB([]);
  await request(`/national/search?cursor=${encodeCursor(row(7, null))}`, undated);
  assert.deepEqual(undated.calls[0].values, [7, 21]);
  assert.match(undated.calls[0].sql, /r.event_date IS NULL AND r.id < \?/);
});

test("bad cursors, limits and dates return 400 before querying", async () => {
  const db = fakeDB();
  const cursors = ["", "!", "a", btoa("null"), btoa('{}'), btoa('{"date":"2026-02-30","id":1}'),
    btoa('{"date":"2026-11-18","id":-1}'), btoa('{"date":null,"id":"1"}'),
    btoa('{"date":null,"id":1,"extra":true}')];
  for (const cursor of cursors) assert.equal((await request(`/national/search?cursor=${encodeURIComponent(cursor)}`, db)).status, 400);
  for (const params of ["limit=0", "limit=-1", "limit=abc", "limit=1.5", "from=2026-02-30", "from=2026-11-18&to=2026-01-01"])
    assert.equal((await request(`/national/search?${params}`, db)).status, 400);
  assert.equal(db.calls.length, 0);
});

test("FTS syntax becomes one quoted phrase and filters are bound", async () => {
  const db = fakeDB();
  const q = '警察局" OR title:* NOT "消防';
  const jurisdiction = "臺中市' OR 1=1--";
  const params = new URLSearchParams({ q, jurisdiction, kind: "bill", from: "2026-01-01", to: "2026-12-31" });
  assert.equal((await request(`/national/search?${params}`, db)).status, 200);
  assert.match(db.calls[0].sql, /records_fts MATCH \?/);
  assert.equal(db.calls[0].values[0], '"警察局"" OR title:* NOT ""消防"');
  assert.equal(db.calls[0].values[1], jurisdiction);
  assert.ok(!db.calls[0].sql.includes(jurisdiction));
});

test("short queries use escaped LIKE for percent underscore and backslash", async () => {
  for (const [q, expected] of [["%_", "%\\%\\_%"], ["\\", "%\\\\%"], ["警察", "%警察%"], ["😀", "%😀%"]]) {
    const db = fakeDB();
    assert.equal((await request(`/national/search?q=${encodeURIComponent(q)}`, db)).status, 200);
    assert.match(db.calls[0].sql, /LIKE \? ESCAPE '\\'/);
    assert.equal(db.calls[0].values[0], expected);
  }
});

test("unavailable binding and failed queries return sanitized 503", async () => {
  for (const db of [undefined, { prepare() { throw new Error("credential private detail"); } },
    { prepare() { return { bind() { return { all: async () => ({ success: false }) }; } }; } }]) {
    const response = await request("/national/search", db);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "NATIONAL_STORE_UNAVAILABLE" });
  }
  const response = await request("/national/record/1", { prepare() { return { bind() {
    return { first: async () => { throw new Error("private"); } };
  } }; } });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "NATIONAL_STORE_UNAVAILABLE" });
});

test("record IDs are positive safe integers and missing records return 404", async () => {
  const db = fakeDB();
  for (const id of ["0", "-1", "01", "1.5", "1e2", "abc", "9007199254740992", "1/extra", ""])
    assert.equal((await request(`/national/record/${id}`, db)).status, 400);
  assert.equal(db.calls.length, 0);
  assert.equal((await request("/national/record/42", db)).status, 404);
  assert.deepEqual(db.calls[0].values, [42]);
});

test("national routes retain gateway CORS and rate limits", async () => {
  const db = fakeDB();
  const allowed = await request("/national/search", db, { headers: { Origin: "https://allowed.example" } });
  assert.equal(allowed.headers.get("Access-Control-Allow-Origin"), "https://allowed.example");
  assert.equal((await request("/national/search", db, { headers: { Origin: "https://evil.example" } })).status, 403);
  assert.equal((await request("/national/search", db, { method: "OPTIONS", headers: { Origin: "https://allowed.example" } })).status, 204);
  let response;
  for (let i = 0; i < 61; i++) response = await request("/national/search", db, { headers: { "CF-Connecting-IP": "fixed-rate-test" } });
  assert.equal(response.status, 429);
});

test("full-text first page adds a capped total; later pages do not count", async () => {
  const counting = (total, rows = Array.from({ length: 21 }, (_, i) => row(21 - i))) => {
    const db = fakeDB(rows);
    const prepare = db.prepare;
    db.prepare = sql => sql.startsWith("SELECT COUNT") ? { bind(...values) {
      db.calls.push({ sql, values }); return { first: async () => (total instanceof Error ? Promise.reject(total) : { total }) };
    } } : prepare(sql);
    return db;
  };
  let db = counting(220);
  let body = await (await request("/national/search?q=" + encodeURIComponent("監視器") + "&jurisdiction=臺北市", db)).json();
  assert.equal(body.total, 220);
  assert.equal(body.total_capped, false);
  assert.match(db.calls[1].sql, /^SELECT COUNT\(\*\) AS total FROM \(SELECT 1 FROM records r WHERE .*records_fts MATCH .* LIMIT 1001\)$/);
  assert.deepEqual(db.calls[1].values, ['"監視器"', "臺北市"]);
  body = await (await request("/national/search?q=" + encodeURIComponent("監視器"), counting(1001))).json();
  assert.deepEqual([body.total, body.total_capped], [1000, true]);
  body = await (await request("/national/search?q=" + encodeURIComponent("監視器"), counting(new Error("quota")))).json();
  assert.equal(body.records.length, 20);
  assert.equal("total" in body, false);
  db = counting(5, [row(1)]);
  body = await (await request("/national/search?q=" + encodeURIComponent("警察"), db)).json();
  assert.equal(db.calls.length, 1);
  assert.equal(body.total, 1);
  assert.equal(body.total_capped, false);
  db = counting(5);
  body = await (await request(`/national/search?q=${encodeURIComponent("監視器")}&cursor=${encodeCursor(row(5))}`, db)).json();
  assert.equal(db.calls.length, 1);
  assert.equal("total" in body, false);
});

test("topic=police filters search and feed through stored police ids and combines with other filters", async () => {
  const sqlite = new DatabaseSync(":memory:");
  try {
    sqlite.exec(`CREATE TABLE records (
      id INTEGER PRIMARY KEY, source_id TEXT, kind TEXT, jurisdiction TEXT, external_id TEXT,
      title TEXT, case_number TEXT, event_date TEXT, authority TEXT, official_url TEXT,
      provider_url TEXT, license TEXT, rights_class TEXT, fetched_at TEXT,
      proposer TEXT, cosigners TEXT, committee TEXT, outcome TEXT
    ); CREATE TABLE police_records (record_id INTEGER PRIMARY KEY);`);
    const insert = sqlite.prepare("INSERT INTO records VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const [id, title, kind] of [[1, "警察勤務議案", "bill"], [2, "一般用品採購", "award"], [3, "治安會報", "bill_gov"]]) {
      insert.run(id, "N-TEST", kind, "全國", String(id), title, null, "2026-12-01", null,
        "https://example.org/" + id, null, null, "METADATA_ONLY", "2026-12-01T00:00:00Z", null, null, null, null);
    }
    sqlite.prepare("INSERT INTO police_records VALUES (?)").run(1);
    sqlite.prepare("INSERT INTO police_records VALUES (?)").run(3);
    const db = { prepare: sql => ({ bind: (...values) => ({
      all: async () => ({ success: true, results: sqlite.prepare(sql).all(...values) }),
      first: async () => sqlite.prepare(sql).get(...values) ?? null,
    }) }) };

    const search = await request("/national/search?topic=police&kind=bill&sort=recent", db);
    assert.equal(search.status, 200);
    assert.deepEqual((await search.json()).records.map(row => row.id), [1]);

    const feed = await request("/national/feed.xml?topic=police", db);
    assert.equal(feed.status, 200);
    const body = await feed.text();
    assert.deepEqual([...body.matchAll(/<guid isPermaLink="false">national-(\d+)<\/guid>/g)].map(match => Number(match[1])), [3, 1]);
  } finally { sqlite.close(); }
});

test("invalid, empty, and repeated topic values return 400 before querying", async () => {
  const db = fakeDB();
  for (const path of ["/national/search?topic=traffic", "/national/search?topic=", "/national/search?topic=police&topic=police",
    "/national/search?topic=police&topic=traffic", "/national/feed.xml?topic=traffic", "/national/feed.xml?topic="]) {
    assert.equal((await request(path, db)).status, 400, path);
  }
  assert.equal(db.calls.length, 0);
});
