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
  insert.run(1, "council_written_interpellation", "桃園市", "1", "增設路口監視器", "2026-05-01", "https://example.org/1");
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

test("rules drop a bare count quantifier that is the whole keyword", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    const result = await ask(env, "臺中市議會下個會期最可能被追問的三個警政議題是什麼？");
    assert.equal(result.filters.q, undefined);
    assert.equal(result.filters.jurisdiction, "臺中市");
    assert.equal(result.filters.topic, "police");
  } finally { sqlite.close(); }
});

test("rules drop count quantifiers but keep the topic keyword", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    for (const question of [
      "桃園市議員最常問的三個監視器議題？",
      "桃園市議員最常問的五大監視器議題？",
      "桃園市議員最常問的兩項監視器議題？",
      "桃園市議員最常問的3個監視器議題？",
    ]) {
      const result = await ask(env, question);
      assert.equal(result.filters.q, "監視器", question);
      assert.equal(result.filters.jurisdiction, "桃園市", question);
      assert.deepEqual(result.records.map(row => row.id), [1], question);
    }
  } finally { sqlite.close(); }
});

test("a place name starting with a numeral is kept", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    const result = await ask(env, "桃園市議員質詢三民分局？");
    assert.equal(result.filters.q, "三民分局");
  } finally { sqlite.close(); }
});
