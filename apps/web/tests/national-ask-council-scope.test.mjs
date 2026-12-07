import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask scopes council-worded questions to council and Legislative Yuan records", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "bill", "臺中市", "1", "監視器設置", "2026-01-01");
  insert.run(2, "dataset", "臺中市", "2", "監視器設置點位", "2026-03-01");
  insert.run(3, "tender", "臺中市", "3", "監視器採購", "2026-02-01");
  insert.run(4, "ly_interp", "立法院", "4", "監視器質詢", "2026-01-15");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const ask = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  const get = async path => worker.fetch(new Request(`https://gateway.example${path}`), env);
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  try {
    let result = await ask("臺中市議會監視器提案");
    assert.deepEqual(result.filters, { jurisdiction: "臺中市", q: "監視器" });
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.equal(result.total, 1);
    assert.equal(result.scope, "council");

    result = await ask("全國議會有哪些關於監視器的提案？");
    assert.deepEqual(result.records.map(row => row.id), [4, 1]);
    assert.equal(result.scope, "council");

    result = await ask("臺中市議會監視器");
    assert.deepEqual(result.records.map(row => row.id), [2, 3, 1]);
    assert.equal(result.scope, undefined);

    let response = await get("/national/search?q=監視器&scope=council");
    assert.equal(response.status, 200);
    result = await response.json();
    assert.deepEqual(result.records.map(row => row.id), [4, 1]);
    assert.equal(result.total, 2);

    response = await get("/national/search?q=監視器&scope=bogus");
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "INVALID_ARGUMENTS");
    response = await get("/national/search?q=監視器&scope=council&scope=council");
    assert.equal(response.status, 400);

    env.NATIONAL_ASK_ENABLED = "true";
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"監視器","jurisdiction":"臺中市"}' } }] });
    result = await ask("臺中市議會監視器提案");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.equal(result.scope, "council");
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
