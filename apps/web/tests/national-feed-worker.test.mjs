import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import gateway from "../../../workers/query-gateway/src/index.js";

let sequence = 0;
function fakeDB(rows = []) {
  const calls = [];
  return { calls, prepare(sql) { return { bind(...values) {
    calls.push({ sql, values });
    return { all: async () => ({ success: true, results: rows }) };
  } }; } };
}
function request(path, db, headers = {}) {
  return gateway.fetch(new Request(`https://gateway.example${path}`, { headers: { "CF-Connecting-IP": `feed-${++sequence}`, ...headers } }),
    { NATIONAL_DB: db, ALLOWED_ORIGINS: "https://allowed.example" });
}

test("feed returns escaped public RSS metadata and dates, with gateway headers", async () => {
  const db = fakeDB([{ id: 9, title: `議案 <&> "' 😀`, official_url: "https://example.org/?a=1&b=2",
    jurisdiction: "臺中&市", kind: "bill", case_number: "<123>", event_date: "2026-01-02",
    fetched_at: "2026-03-04T05:06:07Z", proposer: "SECRET PERSON", cosigners: "SECRET COSIGNER" },
  { id: 8, title: "fallback", official_url: "https://example.org/", event_date: "2026-01-02", fetched_at: null }]);
  const response = await request("/national/feed.xml?q=%3C%26&source_id=source&proposer=SECRET%20PERSON", db, { Origin: "https://allowed.example" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/rss+xml; charset=utf-8");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("access-control-allow-origin"), "https://allowed.example");
  const body = await response.text();
  assert.match(body, /^<\?xml version="1\.0" encoding="UTF-8"\?><rss version="2\.0"><channel>/);
  assert.match(body, /議案 &lt;&amp;&gt; &quot;&apos; 😀/);
  assert.match(body, /https:\/\/example\.org\/\?a=1&amp;b=2/);
  assert.match(body, /<guid isPermaLink="false">national-9<\/guid>/);
  assert.match(body, /<pubDate>Wed, 04 Mar 2026 05:06:07 GMT<\/pubDate>/);
  assert.match(body, /<pubDate>Fri, 02 Jan 2026 00:00:00 GMT<\/pubDate>/);
  assert.match(body, /臺中&amp;市 \| bill \| &lt;123&gt; \| 2026-01-02/);
  assert.doesNotMatch(body, /SECRET/);
  assert.match(db.calls[0].sql, /ORDER BY r\.id DESC LIMIT 50$/);
  assert.doesNotMatch(db.calls[0].sql.split(" FROM records r")[0], /proposer|cosigners/);
  assert.deepEqual(db.calls[0].values, ["%<&%", "source", 'proposer : "SECRET PERSON"']);
});

test("feed validates filters before queries and ignores paging", async () => {
  const db = fakeDB(Array.from({ length: 55 }, (_, id) => ({ id, title: "record" })));
  for (const query of ["from=2026-02-30", "from=2026-12-01&to=2026-01-01", "kind=", "proposer=王", "q=%00", "proposer=%00"]) {
    assert.equal((await request(`/national/feed.xml?${query}`, db)).status, 400, query);
  }
  assert.equal(db.calls.length, 0);
  const response = await request("/national/feed.xml?cursor=invalid&limit=0", db);
  assert.equal(response.status, 200);
  assert.equal(((await response.text()).match(/<item>/g) || []).length, 50);
  assert.deepEqual(db.calls[0].values, []);
});

test("feed handles empty results and unavailable database", async () => {
  const response = await request("/national/feed.xml", fakeDB());
  assert.match(await response.text(), /<description>所有資料<\/description><\/channel><\/rss>$/);
  const failed = await request("/national/feed.xml", undefined);
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { error: "NATIONAL_STORE_UNAVAILABLE" });
});

test("feed SQL filters and orders by ingestion id instead of event date", async () => {
  const sqlite = new DatabaseSync(":memory:");
  try {
    sqlite.exec("CREATE TABLE records (id INTEGER, title TEXT, official_url TEXT, fetched_at TEXT, event_date TEXT, jurisdiction TEXT, kind TEXT, case_number TEXT, source_id TEXT, proposer TEXT)");
    const insert = sqlite.prepare("INSERT INTO records VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    insert.run(1, "議案舊", "https://example.org/1", null, "2026-12-01", "臺中", "bill", "1", "council", "王先生");
    insert.run(2, "議案新", "https://example.org/2", null, null, "臺中", "bill", "2", "council", "王先生");
    insert.run(3, "議案其他", "https://example.org/3", null, null, "臺北", "bill", "3", "council", "王先生");
    const db = { prepare: sql => ({ bind: (...values) => ({ all: async () => ({ success: true, results: sqlite.prepare(sql).all(...values) }) }) }) };
    const response = await request("/national/feed.xml?q=議案&jurisdiction=臺中&kind=bill&source_id=council&proposer=王", db);
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.deepEqual([...body.matchAll(/<guid isPermaLink="false">national-(\d+)<\/guid>/g)].map(match => match[1]), ["2", "1"]);
  } finally { sqlite.close(); }
});
