import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { encodeCursor } from "../../../workers/query-gateway/src/national.js";

async function setup() {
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
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  return { sqlite, db };
}

async function search(env, params) {
  const response = await worker.fetch(new Request(`https://gateway.example/national/search?${new URLSearchParams(params)}`), env);
  return { status: response.status, json: await response.json() };
}

test("topic=police with a jurisdiction filter returns a capped total", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, { topic: "police", jurisdiction: "臺中市", limit: "1" });
    assert.equal(status, 200);
    assert.equal(json.records.length, 1);
    assert.equal(json.total, 3);
    assert.equal(json.total_capped, false);
  } finally { console.error = originalError; sqlite.close(); }
});

test("topic=police with a short keyword counts through the topic subset", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, { topic: "police", q: "巡邏", limit: "1" });
    assert.equal(status, 200);
    assert.equal(json.total, 1);
    assert.deepEqual(json.records.map(row => row.id), [1]);
  } finally { console.error = originalError; sqlite.close(); }
});

test("topic=police with facet=jurisdiction returns totals per jurisdiction", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, { topic: "police", facet: "jurisdiction" });
    assert.equal(status, 200);
    assert.equal(json.total, 5);
    assert.deepEqual(json.jurisdiction_counts, [
      { jurisdiction: "臺中市", count: 3 },
      { jurisdiction: "臺北市", count: 1 },
      { jurisdiction: "高雄市", count: 1 },
    ]);
  } finally { console.error = originalError; sqlite.close(); }
});

test("a short keyword without topic still omits total when more pages exist", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, { q: "治安", limit: "1" });
    assert.equal(status, 200);
    assert.equal("total" in json, false);
  } finally { console.error = originalError; sqlite.close(); }
});

test("cursor pages never get a total or facet for topic=police", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, {
      topic: "police", facet: "jurisdiction", cursor: encodeCursor({ event_date: "2026-12-31", id: 999 }),
    });
    assert.equal(status, 200);
    assert.equal("total" in json, false);
    assert.equal("jurisdiction_counts" in json, false);
  } finally { console.error = originalError; sqlite.close(); }
});

test("ask forwards the topic total into the one-sentence answer", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "臺中市警政相關的提案" }),
    }), { NATIONAL_DB: db });
    const json = await response.json();
    assert.deepEqual(json.filters, { jurisdiction: "臺中市", topic: "police" });
    assert.equal(json.total, 3);
    assert.ok(json.answer.sentences.some(sentence => sentence.text.startsWith("共找到 3 筆符合條件的紀錄")));
  } finally { console.error = originalError; sqlite.close(); }
});
