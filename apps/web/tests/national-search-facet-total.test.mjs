import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

async function setup(options = {}) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'),('治安')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, jurisdiction, title, date] of [
    [1, "臺中市", "強化治安巡邏", "2026-01-03"],
    [2, "臺中市", "警察宿舍改建", "2026-01-02"],
    [3, "臺中市", "公園綠化", "2026-01-01"],
    [4, "臺北市", "警察局監視器採購", "2026-01-04"],
    [5, "高雄市", "治安熱點巡守", "2026-01-05"],
    [6, "臺中市", "治安監視器擴增", null],
  ]) insert.run(id, jurisdiction, String(id), title, date, `https://example.org/${id}`);
  const prepared = [];
  const db = { prepare(sql) {
    prepared.push(sql);
    if (options.throwOn && options.throwOn.test(sql)) throw new Error("prepare failed");
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  return { sqlite, db, prepared };
}

async function search(env, params) {
  const response = await worker.fetch(new Request(`https://gateway.example/national/search?${new URLSearchParams(params)}`), env);
  return { status: response.status, json: await response.json() };
}

test("facet sum supplies the total without a separate COUNT query", async () => {
  const { sqlite, db, prepared } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, { topic: "police", facet: "jurisdiction", limit: "1" });
    assert.equal(status, 200);
    assert.equal(json.records.length, 1);
    assert.equal(typeof json.next_cursor, "string");
    assert.equal(json.total, 5);
    assert.equal(json.total_capped, false);
    assert.deepEqual(json.jurisdiction_counts, [
      { jurisdiction: "臺中市", count: 3 },
      { jurisdiction: "臺北市", count: 1 },
      { jurisdiction: "高雄市", count: 1 },
    ]);
    assert.equal(prepared.some(sql => sql.includes("AS total")), false);
  } finally { console.error = originalError; sqlite.close(); }
});

test("a facet sum beyond the cap reports a capped total and omits counts", async () => {
  const { sqlite, db, prepared } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', '高雄市', ?, ?, '2026-01-01', ?, 't', 'h', 'METADATA_ONLY')");
    for (let i = 0; i < 1001; i += 1) {
      insert.run(100 + i, String(100 + i), `詐騙防制大量${i}`, `https://example.org/${100 + i}`);
    }
    const { status, json } = await search({ NATIONAL_DB: db }, { q: "詐騙防制", facet: "jurisdiction" });
    assert.equal(status, 200);
    assert.equal(json.total, 1000);
    assert.equal(json.total_capped, true);
    assert.equal("jurisdiction_counts" in json, false);
    assert.equal(prepared.some(sql => sql.includes("AS total")), false);
  } finally { console.error = originalError; sqlite.close(); }
});

test("a failed facet query falls back to exactly one COUNT query", async () => {
  const { sqlite, db, prepared } = await setup({ throwOn: /GROUP BY/ });
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, { topic: "police", facet: "jurisdiction", limit: "1" });
    assert.equal(status, 200);
    assert.equal(json.total, 5);
    assert.equal("jurisdiction_counts" in json, false);
    assert.equal(prepared.filter(sql => sql.includes("AS total")).length, 1);
  } finally { console.error = originalError; sqlite.close(); }
});

test("a request without a facet still runs exactly one COUNT query", async () => {
  const { sqlite, db, prepared } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, { topic: "police", limit: "1" });
    assert.equal(status, 200);
    assert.equal(json.total, 5);
    assert.equal(prepared.filter(sql => sql.includes("AS total")).length, 1);
  } finally { console.error = originalError; sqlite.close(); }
});
