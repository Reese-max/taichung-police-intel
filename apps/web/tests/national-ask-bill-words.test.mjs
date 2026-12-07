import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask strips trailing bill filler words from the search keyword", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "ly_bill", "立法院", "1", "詐騙防制條例修正草案", "2026-10-01");
  insert.run(2, "ly_interp", "立法院", "2", "酒駕防制質詢", "2026-09-01");
  insert.run(3, "bill", "臺中市", "3", "監視器設置", "2026-01-01");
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
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  try {
    let result = await ask("立法院最近有哪些詐騙防制的法案？");
    assert.deepEqual(result.filters, { jurisdiction: "立法院", q: "詐騙防制" });
    assert.deepEqual(result.records.map(row => row.id), [1]);

    result = await ask("立法院有哪些關於酒駕修法的委員質詢？");
    assert.deepEqual(result.filters, { jurisdiction: "立法院", q: "酒駕" });
    assert.deepEqual(result.records.map(row => row.id), [2]);

    result = await ask("臺中市議會監視器提案");
    assert.deepEqual(result.filters, { jurisdiction: "臺中市", q: "監視器" });

    result = await ask("立法院法案");
    assert.deepEqual(result.filters, { jurisdiction: "立法院" });

    env.NATIONAL_ASK_ENABLED = "true";
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"酒駕修法","jurisdiction":"立法院"}' } }] });
    result = await ask("立法院有哪些關於酒駕修法的委員質詢？");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.filters, { q: "酒駕", jurisdiction: "立法院" });
    assert.deepEqual(result.records.map(row => row.id), [2]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
