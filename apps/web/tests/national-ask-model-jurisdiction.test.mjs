import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask keeps the question's jurisdiction when the model omits or misspells it", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, '2026-01-01', ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "高雄市", "1", "詐騙防制", "https://example.org/1");
  insert.run(2, "臺中市", "2", "詐騙防制", "https://example.org/2");
  insert.run(3, "臺中市", "3", "酒駕防制", "https://example.org/3");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  let content = "{}";
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content } }] });
  console.error = () => {};
  const request = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  const ids = result => result.records.map(row => row.id).sort((a, b) => a - b);
  try {
    content = '{"q":"詐騙"}';
    let result = await request("高雄市議會對詐騙有什麼提案？");
    assert.equal(result.parser.kind, "llm");
    assert.equal(result.filters.jurisdiction, "高雄市");
    assert.equal(result.filters.q, "詐騙");
    assert.deepEqual(ids(result), [1]);

    content = '{"q":"詐騙","jurisdiction":"台中市"}';
    result = await request("台中市議會對詐騙有什麼提案？");
    assert.equal(result.parser.kind, "llm");
    assert.equal(result.filters.jurisdiction, "臺中市");
    assert.deepEqual(ids(result), [2]);

    content = '{"q":"詐騙","jurisdiction":"高雄市"}';
    result = await request("臺中市議會對詐騙有什麼提案？");
    assert.equal(result.parser.kind, "llm");
    assert.equal(result.filters.jurisdiction, "高雄市");
    assert.deepEqual(ids(result), [1]);

    content = '{"q":"詐騙","jurisdiction":"臺中市"}';
    result = await request("各縣市議會對詐騙有什麼提案？");
    assert.equal(result.filters.jurisdiction, undefined);
    assert.deepEqual(ids(result), [1, 2]);

    content = '{"q":"詐騙"}';
    result = await request("詐騙有什麼提案？");
    assert.equal(result.parser.kind, "llm");
    assert.equal(result.filters.jurisdiction, undefined);
    assert.deepEqual(ids(result), [1, 2]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
