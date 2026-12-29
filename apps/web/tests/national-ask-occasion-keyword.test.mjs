import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "council_written_interpellation", "臺中市", "1", "增設路口監視器", "2026-05-01", "https://example.org/1");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  return { sqlite, db };
}

async function ask(env, question) {
  return (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
}

test("rules strip 上次/這次/最後一次/最近一次 occasion words from question keywords", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    for (const question of [
      "臺中市議員上次質詢過哪些監視器問題？",
      "臺中市議員上一次質詢過哪些監視器問題？",
      "臺中市議員這次質詢過哪些監視器問題？",
      "臺中市議員最後一次質詢過哪些監視器問題？",
      "臺中市議員最近一次質詢過哪些監視器問題？",
    ]) {
      const result = await ask(env, question);
      assert.equal(result.filters.q, "監視器", question);
      assert.equal(result.filters.jurisdiction, "臺中市", question);
      assert.deepEqual(result.records.map(row => row.id), [1], question);
    }
  } finally { sqlite.close(); }
});

test("rules still strip 過去 from question keywords", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    const result = await ask(env, "臺中市議員過去質詢過哪些監視器問題？");
    assert.equal(result.filters.q, "監視器");
  } finally { sqlite.close(); }
});
