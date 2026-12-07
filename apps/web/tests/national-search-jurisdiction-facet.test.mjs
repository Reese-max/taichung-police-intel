import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { encodeCursor } from "../../../workers/query-gateway/src/national.js";

function d1(sqlite) {
  return { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
}

async function database() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  return sqlite;
}

function seed(sqlite) {
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, NULL, ?, 't', 'h', 'METADATA_ONLY')");
  let id = 0;
  for (const [jurisdiction, titles] of [
    ["高雄市", ["詐騙防制案1", "詐騙防制案2", "詐騙防制案3"]],
    ["臺中市", ["詐騙防制計畫1", "詐騙防制計畫2"]],
    ["臺南市", ["交通改善案"]],
    [null, ["詐騙防制其他"]],
  ]) {
    for (const title of titles) {
      id += 1;
      insert.run(id, jurisdiction, String(id), title, `https://example.org/${id}`);
    }
  }
}

let sequence = 0;
async function search(query, db) {
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await worker.fetch(new Request(`https://gateway.example/national/search?${query}`, {
      headers: { "CF-Connecting-IP": `facet-${++sequence}` },
    }), { NATIONAL_DB: db });
    return { status: response.status, json: await response.json() };
  } finally { console.error = originalError; }
}

test("facet=jurisdiction returns exact per-jurisdiction counts for the whole result set", async () => {
  const sqlite = await database();
  seed(sqlite);
  try {
    const { status, json } = await search(`q=${encodeURIComponent("詐騙防制")}&facet=jurisdiction`, d1(sqlite));
    assert.equal(status, 200);
    assert.equal(json.records.length, 6);
    assert.deepEqual(json.jurisdiction_counts, [
      { jurisdiction: "高雄市", count: 3 },
      { jurisdiction: "臺中市", count: 2 },
      { jurisdiction: null, count: 1 },
    ]);
  } finally { sqlite.close(); }
});

test("the same search without facet has no jurisdiction_counts key", async () => {
  const sqlite = await database();
  seed(sqlite);
  try {
    const { status, json } = await search(`q=${encodeURIComponent("詐騙防制")}`, d1(sqlite));
    assert.equal(status, 200);
    assert.equal("jurisdiction_counts" in json, false);
  } finally { sqlite.close(); }
});

test("a 2-character keyword never gets a facet", async () => {
  const sqlite = await database();
  seed(sqlite);
  try {
    const { status, json } = await search(`q=${encodeURIComponent("詐騙")}&facet=jurisdiction`, d1(sqlite));
    assert.equal(status, 200);
    assert.equal("jurisdiction_counts" in json, false);
  } finally { sqlite.close(); }
});

test("a cursor page never gets a facet", async () => {
  const sqlite = await database();
  seed(sqlite);
  try {
    const cursor = encodeCursor({ event_date: "2026-01-01", id: 999 });
    const { status, json } = await search(`q=${encodeURIComponent("詐騙防制")}&facet=jurisdiction&cursor=${cursor}`, d1(sqlite));
    assert.equal(status, 200);
    assert.equal("jurisdiction_counts" in json, false);
  } finally { sqlite.close(); }
});

test("invalid and repeated facet values are rejected", async () => {
  const sqlite = await database();
  seed(sqlite);
  try {
    for (const query of ["facet=other", "facet=jurisdiction&facet=jurisdiction"]) {
      const { status } = await search(`q=${encodeURIComponent("詐騙防制")}&${query}`, d1(sqlite));
      assert.equal(status, 400, query);
    }
  } finally { sqlite.close(); }
});

test("facet is omitted when the capped result set exceeds TOTAL_CAP", async () => {
  const sqlite = await database();
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', '高雄市', ?, ?, NULL, ?, 't', 'h', 'METADATA_ONLY')");
  for (let i = 1; i <= 1001; i += 1) {
    insert.run(i, String(i), `詐騙防制大量${i}`, `https://example.org/${i}`);
  }
  try {
    const { status, json } = await search(`q=${encodeURIComponent("詐騙防制")}&facet=jurisdiction`, d1(sqlite));
    assert.equal(status, 200);
    assert.equal("jurisdiction_counts" in json, false);
  } finally { sqlite.close(); }
});

test("a failed facet query does not fail the search", async () => {
  const sqlite = await database();
  seed(sqlite);
  const db = { prepare(sql) {
    if (sql.includes("GROUP BY")) throw new Error("facet unavailable");
    const statement = sqlite.prepare(sql);
    const wrap = values => ({
      run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }),
    });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  try {
    const { status, json } = await search(`q=${encodeURIComponent("詐騙防制")}&facet=jurisdiction&limit=2`, db);
    assert.equal(status, 200);
    assert.equal(json.records.length, 2);
    assert.equal("jurisdiction_counts" in json, false);
  } finally { sqlite.close(); }
});
