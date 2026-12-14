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
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, kind, jurisdiction, title, date] of [
    [1, "bill", "臺中市", "取締酒駕專案", "2026-01-03"],
    [2, "bill", "臺北市", "酒駕累犯處罰", "2026-01-02"],
    [3, "bill_gov", "臺中市", "酒駕宣導計畫", "2026-01-01"],
    [4, "dataset", "高雄市", "酒駕統計開放資料", "2026-01-04"],
    [5, "bill", "臺中市", "公園綠化", "2026-01-05"],
  ]) insert.run(id, kind, jurisdiction, String(id), title, date, `https://example.org/${id}`);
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

test("scope=council with a short keyword returns a capped total", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, { q: "酒駕", scope: "council", limit: "1" });
    assert.equal(status, 200);
    assert.equal(json.records.length, 1);
    assert.equal(json.total, 3);
    assert.equal(json.total_capped, false);
  } finally { console.error = originalError; sqlite.close(); }
});

test("scope=council with facet=jurisdiction returns totals per jurisdiction", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, { q: "酒駕", scope: "council", facet: "jurisdiction" });
    assert.equal(status, 200);
    assert.deepEqual(json.jurisdiction_counts, [
      { jurisdiction: "臺中市", count: 2 },
      { jurisdiction: "臺北市", count: 1 },
    ]);
  } finally { console.error = originalError; sqlite.close(); }
});

test("a short keyword without scope still omits total when more pages exist", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, { q: "酒駕", limit: "1" });
    assert.equal(status, 200);
    assert.equal("total" in json, false);
  } finally { console.error = originalError; sqlite.close(); }
});

test("cursor pages never get a total or facet for scope=council", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, {
      q: "酒駕", scope: "council", facet: "jurisdiction", cursor: encodeCursor({ event_date: "2026-12-31", id: 999 }),
    });
    assert.equal(status, 200);
    assert.equal("total" in json, false);
    assert.equal("jurisdiction_counts" in json, false);
  } finally { console.error = originalError; sqlite.close(); }
});

test("ask forwards the council scope total and jurisdiction counts into the answer", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "各縣市議會有哪些酒駕提案？" }),
    }), { NATIONAL_DB: db });
    const json = await response.json();
    assert.equal(json.total, 3);
    assert.deepEqual(json.jurisdiction_counts, [
      { jurisdiction: "臺中市", count: 2 },
      { jurisdiction: "臺北市", count: 1 },
    ]);
    assert.ok(json.answer.sentences.some(sentence => sentence.text.includes("全部命中的轄區分布：臺中市 2 筆、臺北市 1 筆")));
  } finally { console.error = originalError; sqlite.close(); }
});
