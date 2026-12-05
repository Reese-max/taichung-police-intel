import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, '監視器設置', '2026-01-01', ?, 't', 'h', 'METADATA_ONLY')");
  ["宜蘭縣", "花蓮縣", "新竹市", "臺東縣"].forEach((jurisdiction, i) => insert.run(i + 1, jurisdiction, String(i + 1), `https://example.org/${i + 1}`));
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  return { sqlite, env: { NATIONAL_DB: db } };
}

async function ask(env, question) {
  return (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
}

test("rules resolve counties and cities without guessing ambiguous names", async () => {
  const { sqlite, env } = await setup();
  try {
    for (const [question, filters, ids] of [
      ["宜蘭縣議會關於監視器的議案", { jurisdiction: "宜蘭縣", q: "監視器" }, [1]],
      ["花蓮監視器", { jurisdiction: "花蓮縣", q: "監視器" }, [2]],
      ["新竹市議會監視器", { jurisdiction: "新竹市", q: "監視器" }, [3]],
      ["台東監視器", { jurisdiction: "臺東縣", q: "監視器" }, [4]],
      ["新竹監視器", { q: "新竹監視器" }, []],
      ["臺中市監視器", { jurisdiction: "臺中市", q: "監視器" }, []],
      ["臺中縣監視器", { q: "臺中縣監視器" }, []],
    ]) {
      const result = await ask(env, question);
      assert.deepEqual(result.filters, filters);
      assert.deepEqual(result.records.map(row => row.id), ids);
    }
  } finally { sqlite.close(); }
});

test("model prompt and validation accept expanded jurisdictions", async () => {
  const { sqlite, env } = await setup();
  Object.assign(env, { NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    const prompt = JSON.parse(options.body).messages[0].content;
    for (const jurisdiction of ["宜蘭縣", "花蓮縣", "新竹市", "連江縣"]) assert.ok(prompt.includes(jurisdiction));
    return Response.json({ choices: [{ message: { content: '{"q":"監視器","jurisdiction":"宜蘭縣"}' } }] });
  };
  try {
    const result = await ask(env, "宜蘭監視器");
    assert.deepEqual(result.parser, { kind: "llm", model: "MiniMax-M2.7" });
    assert.equal(result.filters.jurisdiction, "宜蘭縣");
    assert.deepEqual(result.records.map(row => row.id), [1]);
  } finally { globalThis.fetch = originalFetch; sqlite.close(); }
});
