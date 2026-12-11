import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("llm answer puts the MiniMax sentences before the count sentence", async () => {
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
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  const bodies = [];
  globalThis.fetch = async (_url, options) => {
    bodies.push(JSON.parse(options.body));
    return Response.json({ choices: [{ message: { content: '{"sentences":[{"text":"臺中市議會曾審議交通改善案。","ids":[2]},{"text":"另一筆交通改善案也由臺中市議會審議。","ids":[1]}]}' } }] });
  };
  try {
    const written = await (await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "交通" }),
    }), env)).json();
    assert.equal(written.answer.kind, "llm");
    assert.equal(written.answer.sentences[0].text, "臺中市議會曾審議交通改善案。");
    assert.equal(written.answer.sentences[1].text, "另一筆交通改善案也由臺中市議會審議。");
    const countIndex = written.answer.sentences.findIndex(sentence => /共找到|本頁列出/.test(sentence.text));
    assert.ok(countIndex > 1);
    assert.deepEqual([...written.answer.sentences[countIndex].record_ids].sort(), [1, 2]);
    assert.ok(bodies[0].messages[0].content.includes("第一句直接回答使用者的問題"));
    assert.ok(bodies[0].messages[0].content.includes("直接說明查不到什麼，不要推測"));
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
