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
  insert.run(1, "council_written_interpellation", "臺中市", "1", "加強查緝詐騙集團", "2026-05-01", "https://example.org/1");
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

test("rules strip 會期 session phrases and 追問 from question keywords", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    for (const question of [
      "臺中市議會本會期問過詐騙嗎？",
      "臺中市議會這個會期問過詐騙嗎？",
      "臺中市議會上個會期問過詐騙嗎？",
      "臺中市議會上一個會期問過詐騙嗎？",
      "臺中市議會下次會期問過詐騙嗎？",
      "臺中市議會下個會期可能追問詐騙嗎？",
    ]) {
      const result = await ask(env, question);
      assert.equal(result.filters.q, "詐騙", question);
      assert.equal(result.filters.jurisdiction, "臺中市", question);
      assert.deepEqual(result.records.map(row => row.id), [1], question);
    }
  } finally { sqlite.close(); }
});

test("rules keep keywords without session words unchanged", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    const result = await ask(env, "臺中市議員問過詐騙嗎？");
    assert.equal(result.filters.q, "詐騙");
  } finally { sqlite.close(); }
});
