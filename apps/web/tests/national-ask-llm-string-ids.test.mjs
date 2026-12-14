import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask accepts numeric-string record ids in llm output", async () => {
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
  const request = async () => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "交通" }),
  }), env)).json();
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  let respond = () => new Response("missing mock", { status: 500 });
  globalThis.fetch = async () => respond();
  const content = ids => JSON.stringify({ sentences: [{ text: "臺中市議會曾審議交通改善案。", ids }] });
  try {
    for (const ids of [["2"], ["[2]"], [2, "2"]]) {
      respond = () => Response.json({ choices: [{ message: { content: content(ids) } }] });
      const result = await request();
      assert.equal(result.answer.kind, "llm");
      assert.deepEqual(result.answer.sentences[0], { text: "臺中市議會曾審議交通改善案。", record_ids: [2] });
    }
    for (const ids of [["abc"], ["2.5"], [true]]) {
      respond = () => Response.json({ choices: [{ message: { content: content(ids) } }] });
      const result = await request();
      assert.equal(result.answer.kind, "template");
      assert.equal(result.answer.fallback_reason, "MODEL_OUTPUT_INVALID");
    }
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
