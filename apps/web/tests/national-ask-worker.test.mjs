import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask validates, reserves budget, parses and searches official records", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "臺中市", "1", "交通改善", "2026-01-01", "https://example.org/1");
  insert.run(2, "臺中市", "2", "交通改善", "2026-02-01", "https://example.org/2");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "3", NATIONAL_ASK_IP_DAILY_CALLS: "2" };
  const originalFetch = globalThis.fetch;
  let calls = 0, content = '<think>reasoning</think>{"q":"交通","jurisdiction":"臺中市","from":"2026-01-01"}';
  globalThis.fetch = async (url, options) => {
    calls++;
    assert.equal(url, "https://api.minimax.io/v1/chat/completions");
    const body = JSON.parse(options.body);
    assert.equal(body.model, "MiniMax-M2.7");
    assert.equal(body.temperature, 0);
    assert.equal(body.messages[1].content, "交通");
    assert.equal(body.messages.length, 2);
    return Response.json({ choices: [{ message: { content } }] });
  };
  const request = (question, ip = "192.0.2.1", method = "POST") => worker.fetch(new Request("https://gateway.example/national/ask", {
    method, headers: { "CF-Connecting-IP": ip, "Content-Type": "application/json" }, ...(method === "POST" ? { body: JSON.stringify({ question }) } : {}),
  }), env);
  try {
    assert.equal((await request("A123456789")).status, 400);
    assert.equal((await request(" ")).status, 400);
    assert.equal((await request("交通", "ip", "GET")).status, 404);
    assert.equal(calls, 0);
    const result = await (await request("交通")).json();
    assert.deepEqual(result.parser, { kind: "llm", model: "MiniMax-M2.7" });
    assert.deepEqual(result.records.map(row => row.id), [2, 1]);
    assert.equal(result.records[0].official_url, "https://example.org/2");
    assert.equal(result.filters.jurisdiction, "臺中市");
    content = '{"q":"交通","from":"2026-02-30"}';
    assert.equal((await (await request("交通")).json()).parser.kind, "rules");
    assert.equal((await (await request("交通")).json()).parser.fallback_reason, "DAILY_BUDGET_EXCEEDED");
    content = '{"q":"交通","jurisdiction":"其他"}';
    const other = await (await request("交通", "192.0.2.2")).json();
    assert.deepEqual(other.filters, { q: "交通" });
    assert.equal((await (await request("交通", "192.0.2.3")).json()).parser.fallback_reason, "DAILY_BUDGET_EXCEEDED");
    assert.equal(calls, 3);
    const rows = sqlite.prepare("SELECT * FROM national_ask_budget").all();
    assert.equal(rows.reduce((sum, row) => sum + row.calls, 0), 3);
    assert.ok(rows.every(row => /^[a-f0-9]{64}$/.test(row.client_hash)));
    delete env.MINIMAX_API_KEY;
    assert.equal((await (await request("交通", "192.0.2.4")).json()).parser.fallback_reason, "KEY_MISSING");
  } finally { globalThis.fetch = originalFetch; sqlite.close(); }
});
