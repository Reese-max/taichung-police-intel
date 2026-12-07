import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask treats cross-council questions as having no jurisdiction filter", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "臺中市", "1", "監視器設置", "2026-02-01");
  insert.run(2, "全國", "2", "監視器採購", "2026-01-01");
  insert.run(3, "高雄市", "3", "酒駕防制", "2026-01-15");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const request = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  try {
    let result = await request("全國議會有哪些關於監視器的提案？");
    assert.deepEqual(result.filters, { q: "監視器" });
    assert.deepEqual(result.records.map(row => row.id), [1, 2]);
    result = await request("各縣市議會對酒駕有什麼提案？");
    assert.deepEqual(result.filters, { q: "酒駕" });
    assert.deepEqual(result.records.map(row => row.id), [3]);
    result = await request("今年各縣市議會有沒有人提案增加警力？");
    assert.deepEqual(result.filters, { q: "增加警力" });
    assert.deepEqual((await request("全國交通")).filters, { jurisdiction: "全國", q: "交通" });
    assert.deepEqual((await request("臺中市議會監視器")).filters, { jurisdiction: "臺中市", q: "監視器" });

    env.NATIONAL_ASK_ENABLED = "true";
    let content;
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content } }] });
    content = '{"q":"監視器","jurisdiction":"全國"}';
    result = await request("全國議會有哪些關於監視器的提案？");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.filters, { q: "監視器" });
    assert.deepEqual(result.records.map(row => row.id), [1, 2]);
    content = '{"q":"酒駕","jurisdiction":"臺中市"}';
    result = await request("各縣市議會對酒駕有什麼提案？");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.filters, { q: "酒駕" });
    assert.deepEqual(result.records.map(row => row.id), [3]);
    content = '{"q":"監視器","jurisdiction":"臺中市"}';
    result = await request("臺中市議會監視器");
    assert.deepEqual(result.filters, { q: "監視器", jurisdiction: "臺中市" });
    assert.deepEqual(result.records.map(row => row.id), [1]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
