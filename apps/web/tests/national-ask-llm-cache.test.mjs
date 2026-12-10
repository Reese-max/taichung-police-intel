import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask counts the MiniMax answer call against the budget and caches it", async () => {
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
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", NATIONAL_ASK_LLM_ANSWER: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const ask = question => worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env);
  const budgetCalls = async () => (await db.prepare("SELECT SUM(calls) AS n FROM national_ask_budget").first()).n;
  const store = new Map();
  const originalFetch = globalThis.fetch, originalError = console.error, originalCaches = globalThis.caches;
  console.error = () => {};
  let calls = 0;
  let respond = () => new Response("missing mock", { status: 500 });
  globalThis.fetch = async () => { calls++; return respond(); };
  globalThis.caches = { default: {
    match: async req => store.has(req.url) ? new Response(store.get(req.url)) : undefined,
    put: async (req, res) => { store.set(req.url, await res.text()); },
  } };
  try {
    respond = () => Response.json({ choices: [{ message: { content: '{"sentences":[{"text":"臺中市議會曾審議交通改善案。","ids":[2]}]}' } }] });
    const first = await (await ask("交通")).json();
    assert.equal(first.answer.kind, "llm");
    assert.equal(calls, 1);
    assert.equal(store.size, 1);
    assert.equal(await budgetCalls(), 1);

    calls = 0;
    const second = await (await ask("交通")).json();
    assert.equal(calls, 0);
    assert.equal(second.answer.kind, "llm");
    assert.deepEqual(second.answer.sentences, first.answer.sentences);
    assert.equal(await budgetCalls(), 1);

    env.NATIONAL_ASK_DAILY_CALLS = "1";
    const limited = await (await ask("交通改善")).json();
    assert.equal(calls, 0);
    assert.equal(limited.answer.kind, "template");
    assert.equal(limited.answer.fallback_reason, "DAILY_BUDGET_EXCEEDED");

    env.NATIONAL_ASK_DAILY_CALLS = "100";
    respond = () => Response.json({ choices: [{ message: { content: "not json" } }] });
    const invalid = await (await ask("交通改善")).json();
    assert.equal(invalid.answer.kind, "template");
    assert.equal(invalid.answer.fallback_reason, "MODEL_OUTPUT_INVALID");
    assert.equal(store.size, 1);

    const match = caches.default.match;
    caches.default.match = async () => { throw new Error("cache down"); };
    respond = () => Response.json({ choices: [{ message: { content: '{"sentences":[{"text":"臺中市議會曾審議交通改善案。","ids":[2]}]}' } }] });
    const resilient = await ask("交通改善");
    caches.default.match = match;
    assert.equal(resilient.status, 200);
    assert.ok((await resilient.json()).answer);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
    if (originalCaches === undefined) delete globalThis.caches; else globalThis.caches = originalCaches;
    sqlite.close();
  }
});
