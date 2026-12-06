import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask evaluation channel has an independent daily budget", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "臺中市", "1", "交通改善", "2026-01-01", "https://example.org/1");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "1", NATIONAL_ASK_IP_DAILY_CALLS: "1", NATIONAL_ASK_EVAL_TOKEN: "eval-token-0123456789", NATIONAL_ASK_EVAL_DAILY_CALLS: "2" };
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json({ choices: [{ message: { content: '{"q":"交通"}' } }] });
  };
  const request = (token, question = "交通") => worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST",
    headers: { "CF-Connecting-IP": "192.0.2.1", "Content-Type": "application/json", ...(token === undefined ? {} : { "X-Eval-Token": token }) },
    body: JSON.stringify({ question }),
  }), env);
  try {
    let response = await request("wrong-token-000000000");
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "EVAL_TOKEN_INVALID" });
    assert.equal(calls, 0);
    assert.equal((await request("eval-token-0123456789", " ")).status, 400);
    assert.deepEqual(sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('national_ask_budget', 'national_ask_eval_budget')").all(), []);

    let result = await (await request()).json();
    assert.equal(result.parser.kind, "llm");
    assert.equal(Object.hasOwn(result, "channel"), false);
    result = await (await request()).json();
    assert.equal(result.parser.fallback_reason, "DAILY_BUDGET_EXCEEDED");

    for (let i = 0; i < 2; i++) {
      response = await request("eval-token-0123456789");
      assert.equal(response.status, 200);
      result = await response.json();
      assert.equal(result.parser.kind, "llm");
      assert.equal(result.channel, "eval");
    }
    result = await (await request("eval-token-0123456789")).json();
    assert.equal(result.parser.fallback_reason, "DAILY_BUDGET_EXCEEDED");
    assert.equal(result.channel, "eval");
    assert.equal(sqlite.prepare("SELECT COALESCE(SUM(calls),0) AS n FROM national_ask_budget").get().n, 1);
    const rows = sqlite.prepare("SELECT calls FROM national_ask_eval_budget").all();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].calls, 2);
    assert.equal(calls, 3);

    delete env.NATIONAL_ASK_EVAL_TOKEN;
    response = await request("eval-token-0123456789");
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "EVAL_TOKEN_INVALID" });
    env.NATIONAL_ASK_EVAL_TOKEN = "short";
    response = await request("short");
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "EVAL_TOKEN_INVALID" });
    assert.equal(calls, 3);
  } finally {
    globalThis.fetch = originalFetch;
    sqlite.close();
  }
});
